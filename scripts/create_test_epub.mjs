import JSZip from "jszip";
import { writeFile } from "node:fs/promises";

const zip = new JSZip();

zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
zip.file("META-INF/container.xml", `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`);
zip.file("OEBPS/package.opf", `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book-id">furigana-test-book</dc:identifier>
    <dc:title>雨の駅の時計</dc:title>
    <dc:language>ja</dc:language>
    <meta property="dcterms:modified">2026-12-29T00:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="navigation" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="chapter-one" href="chapter-one.xhtml" media-type="application/xhtml+xml"/>
    <item id="chapter-two" href="chapter-two.xhtml" media-type="application/xhtml+xml"/>
    <item id="chapter-three" href="chapter-three.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="chapter-one"/>
    <itemref idref="chapter-two"/>
    <itemref idref="chapter-three"/>
  </spine>
</package>`);

zip.file("OEBPS/nav.xhtml", `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="ja" xml:lang="ja">
  <head><title>目次</title></head>
  <body>
    <nav epub:type="toc">
      <h1>目次</h1>
      <ol>
        <li><a href="chapter-one.xhtml">止まった時計</a></li>
        <li><a href="chapter-two.xhtml">窓の向こう</a></li>
        <li><a href="chapter-three.xhtml">出発の合図</a></li>
      </ol>
    </nav>
  </body>
</html>`);

zip.file("OEBPS/chapter-one.xhtml", `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" lang="ja" xml:lang="ja">
  <head><title>止まった時計</title></head>
  <body>
    <h1>止まった時計</h1>
    <p>夕方、<ruby><rb>相</rb><rt>あい</rt><rb>沢</rb><rt>ざわ</rt></ruby><ruby>麻理<rt>まり</rt></ruby>が小さな<ruby>駅<rt>えき</rt></ruby>に着くと、雨が急に強くなった。改札の上の<ruby>時計<rt>とけい</rt></ruby>は四時十七分で止まっている。麻理はぬれた<ruby>切符<rt>きっぷ</rt></ruby>を本の間にはさんだ。</p>
    <p>「麻理ちゃん、こっち！」と幼なじみの<ruby>水野<rt>みずの</rt></ruby><ruby>京子<rt>きょうこ</rt></ruby>が手を振った。「向こうのベンチなら、雨が当たらないよ」</p>
    <p>ベンチには麻理の近所に住む<ruby>藤野<rt>ふじの</rt></ruby><ruby>健<rt>けん</rt></ruby>が座っていた。健は紙の袋を開けて、「まだあったかいよ」と焼きたてのパンを二人に渡した。</p>
    <p>相沢麻理は時計を見上げた。「あの針が動くまで、ここで少し待ってみようか」</p>
  </body>
</html>`);

zip.file("OEBPS/chapter-two.xhtml", `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" lang="ja" xml:lang="ja">
  <head><title>窓の向こう</title></head>
  <body>
    <h1>窓の向こう</h1>
    <p>待合室の窓を駅員の<ruby>岸本<rt>きしもと</rt></ruby><ruby>悠<rt>ゆう</rt></ruby>が開けた。窓辺の<ruby>風鈴<rt>ふうりん</rt></ruby>が一度だけ鳴り、雨の匂いが部屋に入ってきた。</p>
    <p>「時計は止まっていますが、電車は時刻表どおりです」と岸本悠は言った。「あと十分あります。あわてずに切符を探してください」</p>
    <p>水野京子は曇ったガラスに指で丸を描いた。丸の向こうには、小さな水たまりが見えた。藤野健がそれをのぞき込み、「空が地面にもあるみたいだね」と笑った。</p>
    <p>麻理は本を開いた。ちょうど読みかけのページに切符があって、しおりのようにすっと取れた。</p>
  </body>
</html>`);

zip.file("OEBPS/chapter-three.xhtml", `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" lang="ja" xml:lang="ja">
  <head><title>出発の合図</title></head>
  <body>
    <h1>出発の合図</h1>
    <p>雨が弱くなると、岸本悠が改札の戸を開けた。水野京子は青い<ruby>傘<rt>かさ</rt></ruby>を広げ、相沢麻理がその下に入った。藤野健は紙の袋を大事そうに抱えて、二人のあとを歩いた。</p>
    <p>ホームに電車が入り、窓に待合室の明かりが映った。「帰りにも、あの時計を見てみよう」と京子が言った。麻理はうなずいて、本をかばんにしまった。</p>
    <p>扉が閉まる直前、遠くで風鈴が鳴った。健は小さく手を振った。電車が動くと、水たまりに映った四角い窓が一つずつ後ろへ流れていった。</p>
  </body>
</html>`);

const output = await zip.generateAsync({
  type: "nodebuffer",
  compression: "DEFLATE",
  compressionOptions: { level: 9 },
});
const target = new URL("../public/furigana-test-book.epub", import.meta.url);
await writeFile(target, output);
console.log(`Created ${target.pathname} (${output.length} bytes)`);
