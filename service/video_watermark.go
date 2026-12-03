package service

import (
	"bytes"
	"context"
	"embed"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"golang.org/x/image/draw"
	"golang.org/x/image/font"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/font/sfnt"
	"golang.org/x/image/math/fixed"
	"golang.org/x/image/vector"
)

// Videos made on the web console get the site's watermark when they are copied
// into media storage: a translucent pill in the bottom-right corner that names
// the site and the model, and a 1.5 second end card. Sizes below are in units
// of a 1080-pixel short edge; the PNG assets were rendered at twice that.
const (
	videoEndCardSeconds = 1.5
	videoEndCardFade    = 0.4
	videoAudioFadeOut   = 0.36
	watermarkAssetScale = 2.0

	pillMarginRight  = 54
	pillMarginBottom = 48
	pillPadLeft      = 26
	pillPadRight     = 34
	pillPadY         = 20
	pillGap          = 16
	pillModelText    = 34
	pillModelLogo    = 34
	pillLogoGap      = 10

	cardChipGap     = 90
	cardChipPadX    = 40
	cardChipHeight  = 94
	cardChipRadius  = 28
	cardLabelGap    = 28
	cardModelText   = 42
	cardModelLogo   = 42
	cardBrandMaxFit = 0.82
)

var (
	pillFill   = color.NRGBA{R: 15, G: 23, B: 42, A: 115}
	pillBorder = color.NRGBA{R: 255, G: 255, B: 255, A: 56}
	pillRule   = color.NRGBA{R: 255, G: 255, B: 255, A: 102}
	cardFill   = color.NRGBA{R: 11, G: 15, B: 31, A: 255}
	chipFill   = color.NRGBA{R: 20, G: 24, B: 51, A: 255}
)

// ErrVideoWatermarkUnavailable means this server has no ffmpeg to draw the
// watermark with; videos are then stored as they came.
var ErrVideoWatermarkUnavailable = errors.New("ffmpeg is not installed")

//go:embed watermark_assets
var watermarkAssets embed.FS

type watermarkArt struct {
	brand, card, label image.Image
	font               *opentype.Font
}

var loadWatermarkArt = sync.OnceValues(func() (*watermarkArt, error) {
	art := &watermarkArt{}
	for name, dst := range map[string]*image.Image{"brand.png": &art.brand, "card.png": &art.card, "label.png": &art.label} {
		img, err := readWatermarkPNG(name)
		if err != nil {
			return nil, err
		}
		*dst = img
	}
	ttf, err := watermarkAssets.ReadFile("watermark_assets/Inter-SemiBold.ttf")
	if err != nil {
		return nil, err
	}
	art.font, err = opentype.Parse(ttf)
	return art, err
})

func readWatermarkPNG(name string) (image.Image, error) {
	content, err := watermarkAssets.ReadFile("watermark_assets/" + name)
	if err != nil {
		return nil, err
	}
	return png.Decode(bytes.NewReader(content))
}

// VideoWatermarkModel is the model a watermark names: its display name and, when
// the site has one, its white logo.
type VideoWatermarkModel struct {
	Name string
	Logo image.Image
}

// VideoWatermarkModelFor looks a model up in the pricing catalog: the name
// visitors see, and the logo of the model's icon or else its vendor's.
func VideoWatermarkModelFor(modelName string) VideoWatermarkModel {
	result := VideoWatermarkModel{Name: modelName}
	var iconKey string
	for _, pricing := range model.GetPricing() {
		if pricing.ModelName != modelName {
			continue
		}
		if strings.TrimSpace(pricing.DisplayName) != "" {
			result.Name = strings.TrimSpace(pricing.DisplayName)
		}
		iconKey = pricing.Icon
		if iconKey == "" {
			for _, vendor := range model.GetVendors() {
				if vendor.ID == pricing.VendorID {
					iconKey = vendor.Icon
				}
			}
		}
		break
	}
	// Icons are @lobehub/icons names such as "Doubao.Color"; the logo is the
	// part before the variant.
	iconKey, _, _ = strings.Cut(strings.TrimSpace(iconKey), ".")
	if iconKey != "" && !strings.ContainsAny(iconKey, "/\\") {
		if logo, err := readWatermarkPNG("logos/" + iconKey + ".png"); err == nil {
			result.Logo = logo
		}
	}
	return result
}

type probedVideo struct {
	width, height int
	frameRate     string
	duration      float64
	hasAudio      bool
}

func probeVideo(ctx context.Context, ffprobe, path string) (probedVideo, error) {
	out, err := exec.CommandContext(ctx, ffprobe, "-v", "error",
		"-show_entries", "stream=codec_type,width,height,avg_frame_rate:format=duration",
		"-of", "json", path).Output()
	if err != nil {
		return probedVideo{}, fmt.Errorf("ffprobe: %w", err)
	}
	var probe struct {
		Streams []struct {
			CodecType    string `json:"codec_type"`
			Width        int    `json:"width"`
			Height       int    `json:"height"`
			AvgFrameRate string `json:"avg_frame_rate"`
		} `json:"streams"`
		Format struct {
			Duration string `json:"duration"`
		} `json:"format"`
	}
	if err := common.Unmarshal(out, &probe); err != nil {
		return probedVideo{}, err
	}
	video := probedVideo{frameRate: "25"}
	video.duration, _ = strconv.ParseFloat(probe.Format.Duration, 64)
	for _, stream := range probe.Streams {
		switch stream.CodecType {
		case "video":
			if video.width == 0 {
				video.width, video.height = stream.Width, stream.Height
				if num, den, ok := strings.Cut(stream.AvgFrameRate, "/"); ok && num != "0" && den != "0" {
					video.frameRate = stream.AvgFrameRate
				}
			}
		case "audio":
			video.hasAudio = true
		}
	}
	if video.width <= 0 || video.height <= 0 || video.width%2 != 0 || video.height%2 != 0 {
		return probedVideo{}, fmt.Errorf("unsupported video size %dx%d", video.width, video.height)
	}
	return video, nil
}

// WatermarkVideo draws the corner pill over the video at src and appends the
// end card, into a new MP4 file whose path it returns; the caller removes it.
func WatermarkVideo(ctx context.Context, src string, target VideoWatermarkModel) (string, error) {
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		return "", ErrVideoWatermarkUnavailable
	}
	ffprobe, err := exec.LookPath("ffprobe")
	if err != nil {
		return "", ErrVideoWatermarkUnavailable
	}
	art, err := loadWatermarkArt()
	if err != nil {
		return "", err
	}
	video, err := probeVideo(ctx, ffprobe, src)
	if err != nil {
		return "", err
	}

	scale := float64(min(video.width, video.height)) / 1080
	name := watermarkModelName(art.font, target.Name)
	overlay := art.drawPill(video.width, video.height, scale, name, target.Logo)
	card := art.drawEndCard(video.width, video.height, scale, name, target.Logo)

	dir, err := os.MkdirTemp("", "video-watermark-*")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(dir)
	overlayPath, cardPath := dir+"/overlay.png", dir+"/card.png"
	for path, img := range map[string]image.Image{overlayPath: overlay, cardPath: card} {
		var buf bytes.Buffer
		if err := png.Encode(&buf, img); err != nil {
			return "", err
		}
		if err := os.WriteFile(path, buf.Bytes(), 0o600); err != nil {
			return "", err
		}
	}

	out, err := os.CreateTemp("", "video-watermarked-*.mp4")
	if err != nil {
		return "", err
	}
	outPath := out.Name()
	out.Close()

	cardSeconds := strconv.FormatFloat(videoEndCardSeconds, 'f', -1, 64)
	args := []string{"-v", "error", "-y", "-i", src, "-i", overlayPath,
		"-loop", "1", "-framerate", video.frameRate, "-t", cardSeconds, "-i", cardPath}
	filter := "[0:v][1:v]overlay=0:0,format=yuv420p,setsar=1[v0];" +
		fmt.Sprintf("[2:v]format=yuv420p,setsar=1,fade=t=in:st=0:d=%g[v1];", videoEndCardFade)
	maps := []string{"-map", "[v]"}
	if video.hasAudio {
		args = append(args, "-f", "lavfi", "-t", cardSeconds, "-i", "anullsrc=r=48000:cl=stereo")
		audio := "[0:a]aresample=48000,aformat=channel_layouts=stereo"
		if video.duration > 1 {
			audio += fmt.Sprintf(",afade=t=out:st=%.3f:d=%g", video.duration-videoAudioFadeOut, videoAudioFadeOut)
		}
		filter += audio + "[a0];[v0][a0][v1][3:a]concat=n=2:v=1:a=1[v][a]"
		maps = append(maps, "-map", "[a]", "-c:a", "aac", "-b:a", "160k")
	} else {
		filter += "[v0][v1]concat=n=2:v=1:a=0[v]"
	}
	args = append(args, "-filter_complex", filter)
	args = append(args, maps...)
	args = append(args, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
		"-movflags", "+faststart", outPath)

	// The copy job shares the server with the API: let ffmpeg yield to it.
	command := exec.CommandContext(ctx, ffmpeg, args...)
	if nice, err := exec.LookPath("nice"); err == nil {
		command = exec.CommandContext(ctx, nice, append([]string{"-n", "10", ffmpeg}, args...)...)
	}
	var stderr bytes.Buffer
	command.Stderr = &stderr
	if err := command.Run(); err != nil {
		os.Remove(outPath)
		detail := strings.TrimSpace(stderr.String())
		if len(detail) > 500 {
			detail = detail[len(detail)-500:]
		}
		return "", fmt.Errorf("ffmpeg: %w: %s", err, detail)
	}
	return outPath, nil
}

// watermarkModelName keeps a model name the watermark font can draw; names in
// other scripts are left out rather than shown as empty boxes.
func watermarkModelName(f *opentype.Font, name string) string {
	name = strings.TrimSpace(name)
	if utf8.RuneCountInString(name) > 40 {
		return ""
	}
	var buf sfnt.Buffer
	for _, r := range name {
		if index, err := f.GlyphIndex(&buf, r); err != nil || index == 0 && r != ' ' {
			return ""
		}
	}
	return name
}

func watermarkFace(f *opentype.Font, size float64) font.Face {
	face, _ := opentype.NewFace(f, &opentype.FaceOptions{Size: size, DPI: 72, Hinting: font.HintingNone})
	return face
}

// drawText draws white or coloured text whose capital letters are centred on
// centerY, starting at x.
func drawText(dst draw.Image, face font.Face, text string, x, centerY float64, c color.Color) {
	capHeight := float64(face.Metrics().CapHeight) / 64
	drawer := font.Drawer{Dst: dst, Src: image.NewUniform(c), Face: face,
		Dot: fixed.Point26_6{X: fixed.Int26_6(x * 64), Y: fixed.Int26_6((centerY + capHeight/2) * 64)}}
	drawer.DrawString(text)
}

func textWidth(face font.Face, text string) float64 {
	return float64(font.MeasureString(face, text)) / 64
}

// drawScaled draws an asset scaled by factor with its top-left corner at x, y.
func drawScaled(dst draw.Image, src image.Image, x, y, factor float64) {
	size := src.Bounds().Size()
	rect := image.Rect(int(math.Round(x)), int(math.Round(y)),
		int(math.Round(x+float64(size.X)*factor)), int(math.Round(y+float64(size.Y)*factor)))
	draw.CatmullRom.Scale(dst, rect, src, src.Bounds(), draw.Over, nil)
}

// roundedRect adds a rounded rectangle to the path, clockwise or not.
func roundedRect(z *vector.Rasterizer, x, y, w, h, r float64, reverse bool) {
	r = min(r, w/2, h/2)
	k := float32(r * 0.5523)
	x0, y0, x1, y1, rr := float32(x), float32(y), float32(x+w), float32(y+h), float32(r)
	if !reverse {
		z.MoveTo(x0+rr, y0)
		z.LineTo(x1-rr, y0)
		z.CubeTo(x1-rr+k, y0, x1, y0+rr-k, x1, y0+rr)
		z.LineTo(x1, y1-rr)
		z.CubeTo(x1, y1-rr+k, x1-rr+k, y1, x1-rr, y1)
		z.LineTo(x0+rr, y1)
		z.CubeTo(x0+rr-k, y1, x0, y1-rr+k, x0, y1-rr)
		z.LineTo(x0, y0+rr)
		z.CubeTo(x0, y0+rr-k, x0+rr-k, y0, x0+rr, y0)
	} else {
		z.MoveTo(x0+rr, y0)
		z.CubeTo(x0+rr-k, y0, x0, y0+rr-k, x0, y0+rr)
		z.LineTo(x0, y1-rr)
		z.CubeTo(x0, y1-rr+k, x0+rr-k, y1, x0+rr, y1)
		z.LineTo(x1-rr, y1)
		z.CubeTo(x1-rr+k, y1, x1, y1-rr+k, x1, y1-rr)
		z.LineTo(x1, y0+rr)
		z.CubeTo(x1, y0+rr-k, x1-rr+k, y0, x1-rr, y0)
	}
	z.ClosePath()
}

func fillPath(dst draw.Image, c color.Color, build func(z *vector.Rasterizer)) {
	bounds := dst.Bounds()
	z := vector.NewRasterizer(bounds.Dx(), bounds.Dy())
	build(z)
	z.Draw(dst, bounds, image.NewUniform(c), image.Point{})
}

// drawPill draws the corner watermark on a transparent frame the size of the
// video: the site's logo and, after a rule, the model's logo and name.
func (art *watermarkArt) drawPill(width, height int, s float64, name string, logo image.Image) *image.NRGBA {
	frame := image.NewNRGBA(image.Rect(0, 0, width, height))
	assetFactor := s / watermarkAssetScale
	brandSize := art.brand.Bounds().Size()
	brandW, brandH := float64(brandSize.X)*assetFactor, float64(brandSize.Y)*assetFactor

	face := watermarkFace(art.font, pillModelText*s)
	contentW := brandW
	if name != "" {
		contentW += 2*pillGap*s + 2*s + textWidth(face, name)
		if logo != nil {
			contentW += (pillModelLogo + pillLogoGap) * s
		}
	}
	pillH := brandH + 2*pillPadY*s
	pillW := contentW + (pillPadLeft+pillPadRight)*s
	x := float64(width) - pillMarginRight*s - pillW
	y := float64(height) - pillMarginBottom*s - pillH
	border := 2 * s

	fillPath(frame, pillFill, func(z *vector.Rasterizer) {
		roundedRect(z, x+border, y+border, pillW-2*border, pillH-2*border, pillH/2-border, false)
	})
	fillPath(frame, pillBorder, func(z *vector.Rasterizer) {
		roundedRect(z, x, y, pillW, pillH, pillH/2, false)
		roundedRect(z, x+border, y+border, pillW-2*border, pillH-2*border, pillH/2-border, true)
	})

	cursor := x + pillPadLeft*s
	centerY := y + pillH/2
	drawScaled(frame, art.brand, cursor, centerY-brandH/2, assetFactor)
	if name == "" {
		return frame
	}
	cursor += brandW + pillGap*s
	ruleH := 40 * s
	fillPath(frame, pillRule, func(z *vector.Rasterizer) {
		roundedRect(z, cursor, centerY-ruleH/2, 2*s, ruleH, 0, false)
	})
	cursor += 2*s + pillGap*s
	if logo != nil {
		logoFactor := pillModelLogo * s / float64(logo.Bounds().Dy())
		drawScaled(frame, logo, cursor, centerY-pillModelLogo*s/2, logoFactor)
		cursor += (pillModelLogo + pillLogoGap) * s
	}
	drawText(frame, face, name, cursor, centerY, color.White)
	return frame
}

// drawEndCard draws the closing frame: the site's logo and address on the
// dark stage, above a chip that names the model.
func (art *watermarkArt) drawEndCard(width, height int, s float64, name string, logo image.Image) *image.NRGBA {
	frame := image.NewNRGBA(image.Rect(0, 0, width, height))
	draw.Draw(frame, frame.Bounds(), image.NewUniform(cardFill), image.Point{}, draw.Src)

	cardSize := art.card.Bounds().Size()
	brandFactor := min(s/watermarkAssetScale, float64(width)*cardBrandMaxFit/float64(cardSize.X))
	cs := brandFactor * watermarkAssetScale // the card's own scale, smaller on narrow videos
	brandW, brandH := float64(cardSize.X)*brandFactor, float64(cardSize.Y)*brandFactor

	totalH := brandH
	if name != "" {
		totalH += (cardChipGap + cardChipHeight) * cs
	}
	top := (float64(height) - totalH) / 2
	drawScaled(frame, art.card, (float64(width)-brandW)/2, top, brandFactor)
	if name == "" {
		return frame
	}

	face := watermarkFace(art.font, cardModelText*cs)
	labelSize := art.label.Bounds().Size()
	labelFactor := cs / watermarkAssetScale
	labelW, labelH := float64(labelSize.X)*labelFactor, float64(labelSize.Y)*labelFactor
	chipW := labelW + cardLabelGap*cs + textWidth(face, name) + 2*cardChipPadX*cs
	if logo != nil {
		chipW += (cardModelLogo + 12) * cs
	}
	chipH := cardChipHeight * cs
	chipX := (float64(width) - chipW) / 2
	chipY := top + brandH + cardChipGap*cs
	fillPath(frame, chipFill, func(z *vector.Rasterizer) {
		roundedRect(z, chipX, chipY, chipW, chipH, cardChipRadius*cs, false)
	})

	centerY := chipY + chipH/2
	cursor := chipX + cardChipPadX*cs
	drawScaled(frame, art.label, cursor, centerY-labelH/2, labelFactor)
	cursor += labelW + cardLabelGap*cs
	if logo != nil {
		drawScaled(frame, logo, cursor, centerY-cardModelLogo*cs/2, cardModelLogo*cs/float64(logo.Bounds().Dy()))
		cursor += (cardModelLogo + 12) * cs
	}
	drawText(frame, face, name, cursor, centerY, color.White)
	return frame
}
