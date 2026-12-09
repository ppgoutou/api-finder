package router

// Japanese copy of the model family landing pages, served under /ja/video-api.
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

const seoLandingHubTitleJA = "AI 動画生成 API 比較：Seedance・HappyWan・MAGI-2・Wan"
const seoLandingHubDescriptionJA = "1 つの API キーで使える AI 動画 API を比較。ByteDance の Seedance 2.0 / 2.5、HappyWan（Wan 4.0）、MAGI-2、Wan 3.0 の解像度、動画の長さ、参照素材、課金方法をまとめています。"

var seoLandingCommonFAQJA = []seoLandingFAQ{
	{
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
}
