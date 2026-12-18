# Text recognition for "Fill from the bag"

Considra reads a photo of a coffee bag's label on the phone itself, with [Tesseract](https://github.com/tesseract-ocr/tesseract) compiled to WebAssembly by [tesseract.js](https://github.com/naptha/tesseract.js). These files are served from Considra's own site, so no photo and no request leaves for anyone else. They load only when someone taps **Scan the label**, and the service worker then keeps them in a cache of their own.

| File | From | Licence |
|---|---|---|
| `tesseract.esm.min.js`, `worker.min.js` | tesseract.js 7.0.0 (`dist/`) | Apache 2.0, `LICENSE-tesseract.js.md` |
| `tesseract-core-simd-lstm.wasm.js`, `tesseract-core-lstm.wasm.js` | tesseract.js-core 7.0.0 | Apache 2.0, `LICENSE-tesseract.js-core` |
| `lang/eng.traineddata.gz`, `lang/fra.traineddata.gz`, `lang/chi_sim.traineddata.gz` | tessdata_best (integer) models, via `@tesseract.js-data/eng`, `@tesseract.js-data/fra` and `@tesseract.js-data/chi_sim` 1.0.0, folder `4.0.0_best_int`. Chinese (simplified) is fetched only when someone picks Chinese as the label's language. | Apache 2.0 (Tesseract's trained data) |

The SIMD core is used on every phone that supports WebAssembly SIMD (Chrome 91, Safari 16.4 and later); the plain core is the fallback.

To update: `npm i tesseract.js @tesseract.js-data/eng @tesseract.js-data/fra @tesseract.js-data/chi_sim`, copy the same files, and bump `OCR_CACHE` in `sw.js` so phones fetch the new ones.
