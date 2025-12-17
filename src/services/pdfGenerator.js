import fs from 'fs-extra';
import path from 'path';
import puppeteer from 'puppeteer';

const DEFAULT_DEBUG_DIR = path.join(process.cwd(), 'src', 'public', 'uploads', 'invoices', 'debug');

function ensureDebugDir() {
  try {
    fs.ensureDirSync(DEFAULT_DEBUG_DIR);
  } catch (_) {}
}

function toBufferIfPossible(value) {
  if (!value) return null;
  if (Buffer.isBuffer(value)) return value;
  if (ArrayBuffer.isView(value) && value.buffer) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) {
    return Buffer.from(value);
  }
  if (value?.data && (ArrayBuffer.isView(value.data) || value.data instanceof ArrayBuffer)) {
    try {
      return toBufferIfPossible(value.data);
    } catch (_) {}
  }
  return null;
}

export async function generatePdfBufferFromHtml(html, options = {}) {
  const {
    format = 'A4',
    margin = { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' },
    debug = false,
    launchArgs = [],
  } = options;

  if (debug) ensureDebugDir();

  let browser;
  let page;

  try {
    browser = await puppeteer.launch({
      args: Array.isArray(launchArgs) && launchArgs.length ? launchArgs : ['--no-sandbox', '--disable-setuid-sandbox'],
      headless: true,
    });

    page = await browser.newPage();
    page.setDefaultNavigationTimeout(45000);
    page.setDefaultTimeout(45000);

    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 40000 });

    const rawResult = await page.pdf({
      format,
      printBackground: true,
      margin,
    });

    const pdfBuffer = toBufferIfPossible(rawResult);
    if (pdfBuffer) return pdfBuffer;

    if (debug) {
      const stamp = Date.now();
      const htmlPath = path.join(DEFAULT_DEBUG_DIR, `debug_${stamp}.html`);
      const screenshotPath = path.join(DEFAULT_DEBUG_DIR, `debug_${stamp}.png`);
      await fs.writeFile(htmlPath, html, 'utf8');
      await page.screenshot({ path: screenshotPath, fullPage: true });
    }

    throw new Error('PDF generator did not return a valid Buffer');
  } catch (err) {
    if (debug && page) {
      try {
        const stamp = Date.now();
        const htmlPath = path.join(DEFAULT_DEBUG_DIR, `error_${stamp}.html`);
        const screenshotPath = path.join(DEFAULT_DEBUG_DIR, `error_${stamp}.png`);
        await fs.writeFile(htmlPath, html, 'utf8');
        await page.screenshot({ path: screenshotPath, fullPage: true });
      } catch (_) {}
    }
    throw err;
  } finally {
    try { if (page) await page.close(); } catch (_) {}
    try { if (browser) await browser.close(); } catch (_) {}
  }
}

export async function savePdfBuffer(buffer, relativePath) {
  const outPath = path.resolve(process.cwd(), relativePath);
  await fs.ensureDir(path.dirname(outPath));
  await fs.writeFile(outPath, buffer);
  return outPath;
}
