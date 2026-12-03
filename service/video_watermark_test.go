package service

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestWatermarkVideoAppendsEndCardAndKeepsFormat(t *testing.T) {
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg is not installed")
	}
	ffprobe, err := exec.LookPath("ffprobe")
	require.NoError(t, err)
	kling, err := readWatermarkPNG("logos/Kling.png")
	require.NoError(t, err)

	cases := []struct {
		name      string
		size      string
		withAudio bool
		model     VideoWatermarkModel
	}{
		{name: "landscape with audio and logo", size: "640x360", withAudio: true, model: VideoWatermarkModel{Name: "Kling 2.1", Logo: kling}},
		{name: "portrait without audio or logo", size: "360x640", model: VideoWatermarkModel{Name: "MAGI-2"}},
		{name: "name the font cannot draw", size: "640x360", withAudio: true, model: VideoWatermarkModel{Name: "可灵"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			src := filepath.Join(t.TempDir(), "in.mp4")
			args := []string{"-v", "error", "-f", "lavfi", "-i", "testsrc=size=" + tc.size + ":rate=24:duration=2"}
			if tc.withAudio {
				args = append(args, "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100:duration=2", "-shortest")
			}
			args = append(args, "-pix_fmt", "yuv420p", src)
			require.NoError(t, exec.Command(ffmpeg, args...).Run())

			out, err := WatermarkVideo(context.Background(), src, tc.model)
			require.NoError(t, err)
			defer os.Remove(out)

			in, err := probeVideo(context.Background(), ffprobe, src)
			require.NoError(t, err)
			got, err := probeVideo(context.Background(), ffprobe, out)
			require.NoError(t, err)
			assert.Equal(t, in.width, got.width)
			assert.Equal(t, in.height, got.height)
			assert.Equal(t, tc.withAudio, got.hasAudio)
			assert.InDelta(t, in.duration+videoEndCardSeconds, got.duration, 0.15)
		})
	}
}

func TestWatermarkModelNameDropsUndrawableNames(t *testing.T) {
	art, err := loadWatermarkArt()
	require.NoError(t, err)
	assert.Equal(t, "Seedance 2.0", watermarkModelName(art.font, " Seedance 2.0 "))
	assert.Equal(t, "", watermarkModelName(art.font, "可灵 2.1"))
}
