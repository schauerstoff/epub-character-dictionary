export const testEpubTitle = "The Clock at the Rainy Station";
export const testEpubUrl = `${import.meta.env.BASE_URL}furigana-test-book.epub`;
export const testEpubFileName = `${testEpubTitle}.epub`;

export async function fetchTestEpub() {
  const response = await fetch(testEpubUrl);
  if (!response.ok) throw new Error("The test EPUB could not be loaded.");
  return new File([await response.blob()], testEpubFileName, { type: "application/epub+zip" });
}
