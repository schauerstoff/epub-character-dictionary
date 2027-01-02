import JSZip from "jszip";

type Chapter = { body: string; navigation?: boolean; nonLinear?: boolean };

async function buildEpub(chapters: Chapter[]) {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file("META-INF/container.xml", `
    <container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
      <rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles>
    </container>
  `);
  const manifest = chapters.map(({ navigation }, index) =>
    `<item id="chapter-${index}" href="text/chapter-${index}.xhtml" media-type="application/xhtml+xml"${navigation ? ' properties="nav"' : ""}/>`
  ).join("");
  const spine = chapters.map(({ nonLinear }, index) =>
    `<itemref idref="chapter-${index}"${nonLinear ? ' linear="no"' : ""}/>`
  ).join("");
  zip.file("EPUB/book.opf", `
    <package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="test-book">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:identifier id="test-book">test-book</dc:identifier>
        <dc:title>Test Book</dc:title>
        <dc:language>ja</dc:language>
      </metadata>
      <manifest>${manifest}</manifest>
      <spine>${spine}</spine>
    </package>
  `);
  chapters.forEach(({ body }, index) => {
    zip.file("EPUB/text/chapter-" + index + ".xhtml",
      `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Test chapter</title></head><body>${body}</body></html>`);
  });
  return zip.generateAsync({ type: "arraybuffer" });
}

export const firstMeetingEpub = () => buildEpub([
  { body: "<p><ruby><rb>相</rb><rt>あい</rt><rb>沢</rb><rt>ざわ</rt></ruby><ruby>麻理<rt>まり</rt></ruby>は<ruby>駅<rt>えき</rt></ruby>に着いた。</p>" },
  { body: "<p>相沢麻理は手を振った。<ruby>相沢<rt>あいざわ</rt></ruby><ruby>麻理<rt>まり</rt></ruby>は笑った。</p>" },
]);

export const multipleReadingsEpub = () => buildEpub([
  { body: "<p>" + "前".repeat(110) + "<ruby>明<rp>（</rp><rt>あきら</rt><rp>）</rp></ruby>" + "後".repeat(110) + "</p>" },
  { body: "<p><ruby>明<rt>めい</rt></ruby>は来た。明は席に着いた。明は話した。明は笑った。明は帰った。</p>" },
]);

export const readingOrderEpub = () => buildEpub([
  { navigation: true, body: "<p><ruby>目次<rt>もくじ</rt></ruby></p>" },
  { nonLinear: true, body: "<p><ruby>付録<rt>ふろく</rt></ruby></p>" },
  { body: "<nav><ruby>案内<rt>あんない</rt></ruby></nav><p><ruby>健<rt>KEN</rt></ruby>と<ruby>レイ<rt>レイ</rt></ruby>が<ruby>京子<rt>きょうこ</rt></ruby>を待った。</p>" },
]);

export const honorificsEpub = () => buildEpub([
  { body: "<p>「リナさん、こちらへ」と声がした。リナは笑った。カタリナも笑った。「担当の田中先生です」。</p><p>「<ruby>相沢<rt>あいざわ</rt></ruby>さん」。「たくさん歩いた」。</p>" },
  { body: "<p>リナサンも歩いた。アレクサンダーは立ち止まった。リナは手を振った。</p>" },
]);
