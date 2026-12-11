package router

// Japanese copy of the model family landing pages, served under /ja/video-api
// and /ja/image-api.
// Each entry translates the page with the same slug in seoLandings; a page
// without an entry here has no Japanese version. Like the English copy, it
// names no prices: the React page shows them from /api/pricing.

// seoLandingCopy is the translated text of one landing page.
type seoLandingCopy struct {
	Title       string
	Description string
	Intro       string
	Highlights  []string
	Sections    []seoLandingSection
	FAQ         []seoLandingFAQ
}

var seoLandingHubsJA = map[string]seoLandingHub{
	"video": {
		title:       "AI 動画生成 API 比較：Seedance・HappyWan・MAGI-2・Wan",
		description: "1 つの API キーで使える AI 動画 API を比較。ByteDance の Seedance 2.0 / 2.5、HappyWan（Wan 4.0）、MAGI-2、Wan 3.0 の解像度、動画の長さ、参照素材、課金方法をまとめています。",
	},
	"image": {
		title:       "AI 画像生成 API 比較：Nano Banana・GPT Image・Seedream・Midjourney",
		description: "1 つの API キーで使える AI 画像 API を比較。Google の Nano Banana、OpenAI の GPT Image、ByteDance の Seedream、Midjourney、Qwen Image、Kling Image の解像度、参照画像、課金方法をまとめています。",
	},
}

var seoLandingCommonFAQJA = map[string][]seoLandingFAQ{
	"video": {{
		Question: "BytePlus、Volcano Engine、Alibaba Cloud のアカウントは必要ですか？",
		Answer:   "不要です。メールアドレスか Google アカウントで登録し、カードで残高をチャージすれば、1 つの API キーで呼び出せます。法人契約、月額料金、最低利用額はありません。",
	},
		{
			Question: "コードを書かなくても使えますか？",
			Answer:   "使えます。ブラウザの動画制作画面で同じモデルを利用でき、プロンプトを書いて参考画像や動画を追加すれば、完成した動画をダウンロードできます。自動化したいときは API を使ってください。",
		},
		{
			Question: "生成に失敗したらどうなりますか？",
			Answer:   "失敗したタスクの料金は自動で残高に返金されます。エラーメッセージには、リクエストを修正すべきか、そのまま再試行すればよいかが表示されます。",
		}},
	"image": {
		{
			Question: "OpenAI、Google Cloud、Midjourney のアカウントは必要ですか？",
			Answer:   "不要です。メールアドレスか Google アカウントで登録し、カードで残高をチャージすれば、1 つの API キーですべてのモデルを呼び出せます。サブスクリプション、月額料金、最低利用額はありません。",
		},
		{
			Question: "コードを書かなくても使えますか？",
			Answer:   "使えます。ブラウザの制作画面で同じ画像モデルを利用でき、プロンプトを書いて参考画像を追加すれば、完成した画像をダウンロードできます。自動化したいときは API を使ってください。",
		},
		{
			Question: "生成に失敗したらどうなりますか？",
			Answer:   "失敗したリクエストには課金されません。エラーメッセージには、リクエストを修正すべきか、そのまま再試行すればよいかが表示されます。",
		},
	},
}

var seoLandingJA = map[string]seoLandingCopy{
	"seedance-2-0": {
		Title:       "Seedance 2.0 API：秒単位の料金・ドキュメント・サンプル",
		Description: "ByteDance の Seedance 2.0 動画 API を 1 つの API キーで。テキストから動画、開始・終了フレーム、参照素材に対応し、480p〜1080p、4〜15 秒、秒単位で課金。",
		Intro:       "Seedance 2.0 は ByteDance の動画生成モデルです。OpenAI 形式の動画 API から呼び出すことも、ブラウザの制作画面で使うこともでき、料金は生成した秒数の分だけです。",
		Highlights: []string{
			"480p・720p・1080p、1 本 4〜15 秒",
			"アスペクト比 16:9・9:16・1:1・4:3・3:4・21:9・9:21",
			"テキストから動画、開始フレーム、開始＋終了フレーム",
			"参照素材：画像最大 9 枚、動画 3 本、音声 3 本",
			"画質・速度・コストに合わせて Standard / Fast / Mini を選択",
		},
		Sections: []seoLandingSection{
			{
				Heading: "Seedance 2.0 API でできること",
				Body:    "商品写真 1 枚からの商品カットや EC 広告、TikTok・Reels・Shorts 向けの縦型動画、絵コンテやプリビズ、カットをまたいでも見た目が変わらないキャラクターアニメーション。プロンプトだけでも、画像で冒頭のフレームを固定しても、参考動画の動きやカメラワークをまねさせることもできます。",
			},
			{
				Heading: "Seedance 2.0 のラインの選び方",
				Body:    "Standard は 1080p まで最も高画質です。Fast は 480p・720p でより早く結果を返し、Mini は下書きや大量生成向けに最も安く使えます。3 つとも同じリクエスト形式なので、model の値を変えるだけで切り替えられます。",
			},
			{
				Heading: "料金のしくみ",
				Body:    "Seedance 2.0 は生成した秒数に応じて、解像度ごとの単価で課金されます。サブスクリプションはなく、動画が完成した時点で残高から差し引かれ、失敗したタスクは返金されます。VIP 会員はすべてのラインが割安になります。",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Seedance 2.0 はオープンソースですか？",
				Answer:   "いいえ。Seedance 2.0 は ByteDance の非公開モデルで、重みは公開されていないため、自分の GPU では動かせません。このような API を通じて利用します。",
			},
			{
				Question: "Seedance 2.0 の動画は何秒まで作れますか？",
				Answer:   "1 本 4〜15 秒です。もっと長い動画は、前のクリップの最後のフレームを次のクリップの開始フレームにして複数本を生成し、つなげてください。",
			},
			{
				Question: "参照素材と開始フレームを同時に使えますか？",
				Answer:   "使えません。1 回のリクエストでは、開始フレーム（必要なら終了フレームも）か参照素材のどちらか一方を使います。参照素材は直接ダウンロードできる公開 HTTPS リンクである必要があります。",
			},
		},
	},
	"seedance-2-5": {
		Title:       "Seedance 2.5 API：料金・ドキュメント・サンプル",
		Description: "ByteDance の Seedance 2.5 API で最長 30 秒の動画を生成。480p〜1080p、参照画像最大 30 枚・参照動画最大 10 本に対応し、秒単位または 1 本単位で課金。",
		Intro:       "Seedance 2.5 は ByteDance の最新動画モデルで、1 本最長 30 秒、2.0 よりはるかに多くの参照素材を扱えます。公式モデルから高速ライン、定額ラインまで、複数のラインを 1 つの API キーで使えます。",
		Highlights: []string{
			"480p・720p・1080p（定額ラインは 4K も）、4〜30 秒",
			"参照画像最大 30 枚、動画 10 本、音声 10 本",
			"テキストから動画、開始フレーム、開始＋終了フレーム",
			"速さの Flash、高い同時実行数の Stable、1 本定額の Flat",
			"公式モデルは既存動画の編集や延長にも対応",
		},
		Sections: []seoLandingSection{
			{
				Heading: "Seedance 2.5 を選ぶ理由",
				Body:    "長く作れるぶん、カットの継ぎ目が減ります。30 秒の広告やシーン全体を 1 回のリクエストで生成できます。参照素材を多く使えるので、キャンペーン全体でキャラクター・商品・声の一貫性を保てます。",
			},
			{
				Heading: "Seedance 2.5 のラインの選び方",
				Body:    "画質重視なら Standard が基本です。Flash は 480p・720p でより速く、より安く使えます。Stable は多数のジョブを同時に流す高同時実行向けです。Flat は長さに関係なく 1 本ごとの定額なので、長尺のクリップに向いています。公式の Doubao モデルはトークン課金で、動画の編集と延長にも対応します。",
			},
			{
				Heading: "料金のしくみ",
				Body:    "多くのラインは生成した秒数に応じて解像度ごとの単価で課金されます。Flat ラインは 1 本ごと、公式モデルはトークン単位の課金です。動画が完成した時点で残高から差し引かれ、失敗したタスクは返金されます。",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Seedance 2.5 と 2.0 の違いは何ですか？",
				Answer:   "Seedance 2.5 は 1 本最長 30 秒（2.0 は 15 秒）で、参照素材も画像 30 枚・動画 10 本・音声 10 本まで使えます（2.0 は 9 枚・3 本・3 本）。短いクリップなら Seedance 2.0 のほうが安く済みます。",
			},
			{
				Question: "Seedance 2.5 はオープンソースですか？",
				Answer:   "いいえ。Seedance 2.5 は ByteDance の非公開モデルで、API からのみ利用できます。",
			},
		},
	},
	"happywan": {
		Title:       "HappyWan（Wan 4.0）API：料金・ドキュメント・サンプル",
		Description: "HappyWan（Wan 4.0）動画 API：480p〜1080p で最長 45 秒、参照画像最大 50 枚・動画 10 本・音声 10 本に対応し、秒単位で課金。",
		Intro:       "HappyWan は Alibaba の Tongyi Wan チームによる動画モデル Wan 4.0 です。当サイトで最も長い最長 45 秒のクリップを作れ、参照素材も最も多く使えます。",
		Highlights: []string{
			"480p・720p・1080p、1 本 2〜45 秒",
			"アスペクト比 16:9・9:16・1:1・4:3・3:4",
			"参照画像最大 50 枚、動画 10 本、音声 10 本",
			"テキストから動画と参照素材に対応（開始・終了フレームは非対応）",
		},
		Sections: []seoLandingSection{
			{
				Heading: "HappyWan が得意なこと",
				Body:    "長く一貫したシーンです。45 秒の商品ストーリー、話し続けるプレゼンター、ミュージッククリップを 1 回のリクエストで作れ、数十枚の参照画像でキャラクターや商品の見た目を安定させられます。",
			},
			{
				Heading: "料金のしくみ",
				Body:    "HappyWan は生成した秒数に応じて、解像度ごとの単価で課金されます。動画が完成した時点で残高から差し引かれ、失敗したタスクは返金されます。",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "HappyWan と Wan 4.0 は同じものですか？",
				Answer:   "はい。HappyWan は動画生成モデル Wan 4.0 の名称です。",
			},
			{
				Question: "HappyWan で開始フレームを指定できますか？",
				Answer:   "できません。HappyWan はテキストプロンプトと参照素材を受け付けます。冒頭のカットを固定したい場合は、開始フレームに対応した Seedance のラインを使ってください。",
			},
		},
	},
	"magi-2": {
		Title:       "MAGI-2 API：音声付き 1080p 動画、1 本単位の料金",
		Description: "Sand AI の MAGI-2 動画 API：映像と音声を同時に生成する 1080p、4〜30 秒、参照画像・動画・音声に対応し、1 本ごとの定額料金。",
		Intro:       "Sand AI の MAGI-2 は、映像と音声を 1 回の生成で同時に作る 1080p の動画モデルです。料金は 1 本単位なので、長いクリップでも短いクリップでも同じ価格です。",
		Highlights: []string{
			"ネイティブ音声付きの 1080p",
			"1 本 4〜30 秒（4〜12 秒のラインもあり）",
			"アスペクト比 16:9・9:16・21:9・4:3・1:1・3:4",
			"参照画像最大 10 枚、動画 5 本、音声 5 本",
			"長さに関係なく 1 本ごとの定額",
		},
		Sections: []seoLandingSection{
			{
				Heading: "MAGI-2 を選ぶべきとき",
				Body:    "セリフ、環境音、映像に合った効果音など、別途音声を付ける手間なく音のある動画が欲しいとき。また、長さで料金が増えないので、長めのクリップを作るときにも向いています。",
			},
			{
				Heading: "料金のしくみ",
				Body:    "MAGI-2 は長さに関係なく、生成した動画 1 本ごとに 1 回課金されます。動画が完成した時点で残高から差し引かれ、失敗したタスクは返金されます。",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "MAGI-2 は開始フレームや終了フレームに対応していますか？",
				Answer:   "対応していません。MAGI-2 はテキストプロンプトと参照素材を受け付けますが、開始・終了フレームは指定できません。",
			},
		},
	},
	"wan-3": {
		Title:       "Wan 3.0 API：低コストの AI 動画、料金とドキュメント",
		Description: "Alibaba Tongyi の Wan 3.0 動画 API：480p・720p で 2〜30 秒、参照画像・動画・音声に対応し、秒単位で課金。",
		Intro:       "Wan 3.0 は Alibaba Tongyi の動画モデルで、当サイトで最も低コストに AI 動画を作れます。480p または 720p で、1 本最長 30 秒です。",
		Highlights: []string{
			"480p・720p、1 本 2〜30 秒",
			"アスペクト比 16:9・9:16・1:1・4:3・3:4・21:9・9:21",
			"参照画像最大 10 枚、動画 5 本、音声 5 本",
			"テキストから動画と参照素材に対応（開始・終了フレームは非対応）",
		},
		Sections: []seoLandingSection{
			{
				Heading: "Wan 3.0 を選ぶべきとき",
				Body:    "下書き、SNS 用クリップ、大量生成など、1080p の精細さよりコストを重視する場面です。Wan 3.0 で試作し、最終版は Seedance や HappyWan で仕上げる使い方がおすすめです。",
			},
			{
				Heading: "料金のしくみ",
				Body:    "Wan 3.0 は生成した秒数に応じて、解像度ごとの単価で課金されます。動画が完成した時点で残高から差し引かれ、失敗したタスクは返金されます。",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Wan 3.0 と HappyWan の違いは何ですか？",
				Answer:   "HappyWan（Wan 4.0）は 1080p・最長 45 秒まで対応し、参照素材もはるかに多く使えます。Wan 3.0 は 720p・30 秒までですが、そのぶん安価です。",
			},
		},
	},
	"nano-banana": {
		Title:       "Nano Banana API：全バージョンの料金・ドキュメント・サンプル",
		Description: "Google の Nano Banana 画像モデルを 1 つの API キーで。Nano Banana 3・2.1・2・Pro・Lite に対応し、テキストから画像、参照画像最大 14 枚での画像編集、1K〜4K、1 枚単位で課金。",
		Intro:       "Nano Banana は Google の Gemini 画像生成モデルの通称で、指示に忠実に従い、顔や商品を崩さずに写真を編集できることで知られています。すべてのバージョンを OpenAI 互換の Images API 1 つで使えます。",
		Highlights: []string{
			"Nano Banana 3・2.1・2・Pro・Lite をまとめて利用",
			"1K・2K・4K 出力（Lite は 512・1K）",
			"テキストから画像、参照画像最大 14 枚での画像から画像",
			"アスペクト比 1:1〜21:9、またはモデルにおまかせ",
			"OpenAI Images API 形式：/v1/images/generations と /v1/images/edits",
		},
		Sections: []seoLandingSection{
			{
				Heading: "Nano Banana API でできること",
				Body:    "変えたい部分を文章で伝えるだけの写真編集、商品を別のシーンに置く合成、画像セット全体で同じキャラクターを保つこと、複数の参照画像を 1 枚にまとめること。画像内の文字も得意なので、ポスター、バナー、サムネイルにも向いています。",
			},
			{
				Heading: "Nano Banana のバージョンの選び方",
				Body:    "参照画像を最も多く使えるのは Nano Banana 3 と 2.1（最大 14 枚）です。Pro と 2 は実績のあるオールラウンダーで、最大 9 枚まで。Lite は 512・1K の下書きや大量生成向けに最も安く使えます。どのバージョンも同じリクエスト形式なので、model の値を変えるだけで切り替えられます。",
			},
			{
				Heading: "料金のしくみ",
				Body:    "Nano Banana は生成した画像 1 枚ごとに課金され、多くのバージョンは解像度ごとの単価です。サブスクリプションはなく、失敗したリクエストには課金されません。",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Nano Banana とは何ですか？",
				Answer:   "Nano Banana は Google の Gemini 画像生成・編集モデルの通称です。ここで使える各バージョンは、いずれもそのモデルです。",
			},
			{
				Question: "自分の画像を送って編集できますか？",
				Answer:   "できます。image フィールドに公開 HTTPS リンクか Base64 画像を渡すか、/v1/images/edits にファイルをアップロードし、変更内容をプロンプトに書いてください。",
			},
		},
	},
	"gpt-image": {
		Title:       "GPT Image API：GPT Image 2・2.5・2.6 の料金とドキュメント",
		Description: "OpenAI の GPT Image モデルを 1 つの API キーで。GPT Image 2.6、2.5 Flare・Sunburst、GPT Image 2 に対応。参照画像最大 16 枚、最大 4K、品質レベル指定、1 枚単位で課金。",
		Intro:       "GPT Image は OpenAI の画像生成モデルで、長いプロンプトへの追従、画像内の文字表現、画像編集に強みがあります。すでに使っているかもしれない OpenAI Images API と同じ形式で呼び出せます。",
		Highlights: []string{
			"GPT Image 2.6、2.5 Flare、2.5 Sunburst、GPT Image 2",
			"最大 4K、品質は low〜max から選択",
			"テキストから画像、参照画像最大 16 枚での画像から画像",
			"GPT Image 2 と 2.6 は透過背景に対応",
			"OpenAI Images API と互換：ベース URL とキーを変えるだけ",
		},
		Sections: []seoLandingSection{
			{
				Heading: "GPT Image が得意なこと",
				Body:    "ポスター、メニュー、スライド、UI モックアップなど文字を読みやすく配置するレイアウト、長いプロンプトからの細かいシーン、画像の一部だけを変えて残りはそのままにする編集。透過出力でステッカー、アイコン、商品の切り抜きも簡単です。",
			},
			{
				Heading: "GPT Image のバージョンの選び方",
				Body:    "GPT Image 2.6 は最新版で、リクエストごとに Flare と Sunburst のシリーズを選べます。GPT Image 2.5 Flare・Sunburst は参照画像を最大 16 枚使え、解像度や品質に関係なく同じ料金です。GPT Image 2 は出力形式も指定できます。",
			},
			{
				Heading: "料金のしくみ",
				Body:    "GPT Image は生成した画像 1 枚ごとに課金されます。サブスクリプションもトークン計算もなく、失敗したリクエストには課金されません。",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "OpenAI SDK で使えますか？",
				Answer:   "使えます。OpenAI SDK のベース URL を当サイトに向け、当サイトの API キーを使い、GPT Image のモデル ID で images.generate または images.edit を呼び出してください。",
			},
			{
				Question: "1 枚にどれくらい時間がかかりますか？",
				Answer:   "API は同期で応答し、高品質の 4K 画像は数分かかることがあります。クライアントのタイムアウトは 300 秒以上に設定してください。",
			},
		},
	},
	"seedream": {
		Title:       "Seedream 5.5 API：ByteDance の画像生成、料金とドキュメント",
		Description: "ByteDance の Seedream 5.5 画像 API を 1 つの API キーで。テキストまたは参照画像最大 10 枚から 2K 画像を生成、横長・縦長に対応、1 枚単位で課金。",
		Intro:       "Seedream は ByteDance の画像生成モデルで、Seedance の画像版にあたります。プロンプトや参照画像から 2K 画像を作れ、静止画を Seedance で動画にするときの相棒にもなります。",
		Highlights: []string{
			"16:9・9:16・21:9 の 2K 出力",
			"テキストから画像、参照画像最大 10 枚での画像から画像",
			"1K〜2K のテキストから画像専用ラインもあり",
			"プロンプトは最大 1,900 文字",
		},
		Sections: []seoLandingSection{
			{
				Heading: "Seedream と Seedance を組み合わせる",
				Body:    "Seedream でキービジュアルを作り、それを Seedance 動画の開始フレームに使えます。どちらも ByteDance のモデルなので、静止画から動画まで雰囲気がそのまま引き継がれます。",
			},
			{
				Heading: "料金のしくみ",
				Body:    "Seedream は生成した画像 1 枚ごとに課金されます。サブスクリプションはなく、失敗したリクエストには課金されません。",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Seedream はオープンソースですか？",
				Answer:   "いいえ。Seedream は ByteDance の非公開モデルで、API からのみ利用できます。",
			},
		},
	},
	"midjourney": {
		Title:       "Midjourney API：HTTP で Midjourney の画像を生成",
		Description: "OpenAI 互換の API で Midjourney の画像を生成。テキストまたは参照画像最大 4 枚、10 種類のアスペクト比、Midjourney のサブスクリプション不要で 1 枚単位の課金。",
		Intro:       "Midjourney は芸術的で完成度の高い画風で知られています。ここでは Discord や Midjourney のサイトを使わず、ほかの画像モデルと同じように API キーと 1 回の HTTP リクエストで呼び出せます。",
		Highlights: []string{
			"テキストから画像、参照画像最大 4 枚での画像から画像",
			"アスペクト比 1:1〜21:9、スマホ向けの 9:16 も",
			"Discord ボットも Midjourney の有料プランも不要",
			"OpenAI Images API 形式",
		},
		Sections: []seoLandingSection{
			{
				Heading: "Midjourney を選ぶべきとき",
				Body:    "コンセプトアート、イラスト、ムードボード、雑誌風のビジュアルなど、正確なレイアウトや文字より画風を重視する場面です。細かい編集や画像内の文字が必要なら、Nano Banana や GPT Image を試してください。",
			},
			{
				Heading: "料金のしくみ",
				Body:    "Midjourney は生成した画像 1 枚ごとに課金されます。受け取った画像の分だけ残高から差し引かれ、失敗したリクエストには課金されません。",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Midjourney のサブスクリプションは必要ですか？",
				Answer:   "不要です。当サイトの残高から 1 枚ごとに支払うので、Midjourney のプランを購入する必要はありません。",
			},
			{
				Question: "1 枚にどれくらい時間がかかりますか？",
				Answer:   "当社のテストでは 1 分半ほどでした。API は同期で応答するため、クライアントのタイムアウトは 150 秒以上に設定してください。",
			},
		},
	},
	"qwen-image": {
		Title:       "Qwen Image API：高速・低コストの画像生成",
		Description: "Alibaba の Qwen Image 2.1 Turbo API：テキストまたは参照画像最大 4 枚、720P〜2K、10 種類のアスペクト比、1 枚単位で課金。",
		Intro:       "Qwen Image は Alibaba Tongyi の画像生成モデルです。Turbo ラインは 1 枚約 20 秒、低価格で画像を返すので、下書きや大量生成に向いています。",
		Highlights: []string{
			"720P・1K・2K 出力",
			"テキストから画像、参照画像最大 4 枚での画像から画像",
			"アスペクト比 1:1〜21:9",
			"当社のテストで 1 枚約 20 秒",
		},
		Sections: []seoLandingSection{
			{
				Heading: "Qwen Image を選ぶべきとき",
				Body:    "スピードとコストを最優先するときです。商品のバリエーション画像の一括生成、SNS 投稿、あとで大きなモデルで仕上げる下書きなどに向いています。",
			},
			{
				Heading: "料金のしくみ",
				Body:    "Qwen Image は生成した画像 1 枚ごとに、解像度ごとの単価で課金されます。失敗したリクエストには課金されません。",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "Qwen Image は日本語や中国語のテキストを扱えますか？",
				Answer:   "Qwen のモデルは英語に加えて中国語などアジアの言語でも学習されているため、それらの言語のプロンプトも使えます。画像内に描かれた文字は、公開前に確認してください。",
			},
		},
	},
	"kling-image": {
		Title:       "Kling 4.0 Image API：2K・4K の画像生成",
		Description: "Kuaishou の Kling 4.0 Image API：テキストから 2K・4K 画像を生成、10 種類のアスペクト比、1 枚単位で課金。",
		Intro:       "Kling Image は Kuaishou の Kling チームによる画像モデルです。バージョン 4.0 はテキストから 2K または 4K の画像を生成し、印刷にも使える鮮明な仕上がりです。",
		Highlights: []string{
			"2K・4K 出力",
			"アスペクト比 1:1〜21:9",
			"テキストから画像（参照画像は非対応）",
		},
		Sections: []seoLandingSection{
			{
				Heading: "Kling Image を選ぶべきとき",
				Body:    "壁紙、キービジュアル、印刷物など、プロンプトだけから大きく精細な画像が欲しいときです。参照画像からの編集には Nano Banana や GPT Image を使ってください。",
			},
			{
				Heading: "料金のしくみ",
				Body:    "Kling Image は生成した画像 1 枚ごとに、解像度ごとの単価で課金されます。失敗したリクエストには課金されません。",
			},
		},
		FAQ: []seoLandingFAQ{
			{
				Question: "動画モデルの Kling と同じものですか？",
				Answer:   "同じ Kuaishou のチームによるモデルです。このページで扱うのは画像モデルで、動画ではなく静止画を生成します。",
			},
		},
	},
}
