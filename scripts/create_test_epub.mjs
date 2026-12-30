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
    <dc:title>Furigana Test Book</dc:title>
    <dc:language>ja</dc:language>
  </metadata>
  <manifest>
    <item id="chapter-one" href="chapter-one.xhtml" media-type="application/xhtml+xml"/>
    <item id="chapter-two" href="chapter-two.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="chapter-one"/>
    <itemref idref="chapter-two"/>
  </spine>
</package>`);

zip.file("OEBPS/chapter-one.xhtml", `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>First meeting</title></head>
  <body>
    <h1>First meeting</h1>
    <p><ruby><rb>相</rb><rt>あい</rt><rb>沢</rb><rt>ざわ</rt></ruby><ruby>麻理<rt>まり</rt></ruby> came to the station.</p>
    <p><ruby>健<rt>けん</rt></ruby> introduced himself to <ruby>京子<rt>きょうこ</rt></ruby>.</p>
    <p>相沢麻理 smiled while 健 waited for 京子.</p>
  </body>
</html>`);

zip.file("OEBPS/chapter-two.xhtml", `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Second meeting</title></head>
  <body>
    <h1>Second meeting</h1>
    <p><ruby>相沢<rt>あいざわ</rt></ruby><ruby>麻理<rt>まり</rt></ruby> remembered the first meeting.</p>
    <p><ruby>健<rt>けん</rt></ruby> waved when <ruby>京子<rt>きょうこ</rt></ruby> arrived.</p>
    <p>相沢麻理, 健, and 京子 left together.</p>
  </body>
</html>`);

const output = await zip.generateAsync({
  type: "nodebuffer",
  compression: "DEFLATE",
  compressionOptions: { level: 9 },
});
const target = "localfiles/Furigana Test Book.epub";
await writeFile(target, output);
console.log(`Created ${target} (${output.length} bytes)`);
