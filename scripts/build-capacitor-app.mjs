import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist-app');

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

const firebaseCdnAliasPlugin = {
  name: 'firebase-cdn-alias',
  setup(build) {
    const mapping = {
      'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js': 'firebase/app',
      'https://www.gstatic.com/firebasejs/10.12.2/firebase-analytics.js': 'firebase/analytics',
      'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js': 'firebase/firestore',
      'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js': 'firebase/auth'
    };
    build.onResolve({ filter: /^https:\/\/www\.gstatic\.com\/firebasejs\// }, (args) => {
      const target = mapping[args.path];
      if (!target) {
        return { errors: [{ text: `Unmapped Firebase CDN import: ${args.path}` }] };
      }
      return build.resolve(target, { resolveDir: ROOT, kind: args.kind });
    });
  }
};

async function buildApp() {
  console.log('Preparing dist-app/ for Capacitor...');
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  // 1. Copy MockOla CSS & static assets
  fs.copyFileSync(path.join(ROOT, 'mock-test', 'mocktest.css'), path.join(DIST, 'mocktest.css'));
  fs.copyFileSync(path.join(ROOT, 'mock-test', 'theme-light.css'), path.join(DIST, 'theme-light.css'));
  fs.copyFileSync(path.join(ROOT, 'logo.svg'), path.join(DIST, 'logo.svg'));
  if (fs.existsSync(path.join(ROOT, 'favicon.ico'))) {
    fs.copyFileSync(path.join(ROOT, 'favicon.ico'), path.join(DIST, 'favicon.ico'));
  }
  copyDirRecursive(path.join(ROOT, 'assets'), path.join(DIST, 'assets'));

  // 2. Bundle mocktest.js + offline-store.js + native-bridge.js + Firebase + Capacitor plugins
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'scripts', 'capacitor-entry.js')],
    bundle: true,
    minify: true,
    sourcemap: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    outfile: path.join(DIST, 'mocktest.bundle.js'),
    plugins: [firebaseCdnAliasPlugin],
    logLevel: 'info'
  });

  // 3. Bundle local Inter fonts (400, 600, 700) so fonts render offline
  const vendorDir = path.join(DIST, 'vendor');
  fs.mkdirSync(vendorDir, { recursive: true });
  const fontEntryCss = [
    '@import "@fontsource/inter/400.css";',
    '@import "@fontsource/inter/600.css";',
    '@import "@fontsource/inter/700.css";'
  ].join('\n');
  await esbuild.build({
    stdin: {
      contents: fontEntryCss,
      resolveDir: ROOT,
      loader: 'css'
    },
    bundle: true,
    minify: true,
    outfile: path.join(vendorDir, 'inter.css'),
    loader: {
      '.woff2': 'file',
      '.woff': 'file'
    },
    assetNames: 'fonts/[name]-[hash]'
  });

  // 4. Copy MathJax v3 locally for offline math rendering
  const mathjaxSrc = path.join(ROOT, 'node_modules', 'mathjax', 'es5');
  const mathjaxDest = path.join(vendorDir, 'mathjax');
  if (fs.existsSync(mathjaxSrc)) {
    fs.mkdirSync(mathjaxDest, { recursive: true });
    fs.copyFileSync(path.join(mathjaxSrc, 'tex-mml-chtml.js'), path.join(mathjaxDest, 'tex-mml-chtml.js'));
    copyDirRecursive(
      path.join(mathjaxSrc, 'output', 'chtml', 'fonts', 'woff-v2'),
      path.join(mathjaxDest, 'output', 'chtml', 'fonts', 'woff-v2')
    );
  }

  // 5. Transform mock-test/mocktest.html -> dist-app/index.html with relative paths
  let html = fs.readFileSync(path.join(ROOT, 'mock-test', 'mocktest.html'), 'utf8');
  html = html
    .replace(/href="\/assets\//g, 'href="./assets/')
    .replace(/href="\/favicon\.ico"/g, 'href="./favicon.ico"')
    .replace(/src="\/logo\.svg[^"]*"/g, 'src="./logo.svg"')
    .replace(/<link rel="manifest"[^>]*>\s*/g, '')
    .replace(/<link rel="preconnect" href="https:\/\/fonts\.(googleapis|gstatic)\.com"[^>]*>\s*/g, '')
    .replace(/<link rel="preload" as="style" href="https:\/\/fonts\.googleapis\.com[\s\S]*?<\/noscript>\s*/g, '<link rel="stylesheet" href="./vendor/inter.css" />\n  ')
    .replace(/href="\/mock-test\/mocktest\.css[^"]*"/g, 'href="./mocktest.css"')
    .replace(/href="\/mock-test\/theme-light\.css[^"]*"/g, 'href="./theme-light.css"')
    .replace(
      /<script type="module" src="\/mock-test\/mocktest\.js[^"]*"><\/script>/,
      '<script>window.__MOCKOLA_LOCAL_MATHJAX__ = "./vendor/mathjax/tex-mml-chtml.js";</script>\n  <script src="./mocktest.bundle.js"></script>'
    );

  fs.writeFileSync(path.join(DIST, 'index.html'), html, 'utf8');

  // 6. Copy Student Tools pages & shared assets into dist-app/tools/ with relative links
  const toolsSrc = path.join(ROOT, 'tools');
  const toolsDest = path.join(DIST, 'tools');
  if (fs.existsSync(toolsSrc)) {
    fs.mkdirSync(toolsDest, { recursive: true });
    for (const file of fs.readdirSync(toolsSrc)) {
      const srcPath = path.join(toolsSrc, file);
      const destPath = path.join(toolsDest, file);
      if (!file.endsWith('.html')) {
        if (fs.statSync(srcPath).isFile()) {
          fs.copyFileSync(srcPath, destPath);
        }
        continue;
      }
      let toolHtml = fs.readFileSync(srcPath, 'utf8');
      toolHtml = toolHtml
        .replace(/href="\/assets\//g, 'href="../assets/')
        .replace(/href="\/favicon\.ico"/g, 'href="../favicon.ico"')
        .replace(/src="\/logo\.svg[^"]*"/g, 'src="../logo.svg"')
        .replace(/href="\/tools\//g, 'href="./')
        .replace(/src="\/tools\//g, 'src="./')
        .replace(/<link rel="manifest"[^>]*>\s*/g, '')
        .replace('</head>', '  <script>window.__MOCKOLA_APP_BASE__ = \'../index.html\';</script>\n</head>');
      fs.writeFileSync(destPath, toolHtml, 'utf8');
    }
  }

  console.log('Built Capacitor web bundle in dist-app/');
}

buildApp().catch((err) => {
  console.error('Failed to build Capacitor app:', err);
  process.exit(1);
});
