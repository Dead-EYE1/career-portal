import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ANDROID_DIR = path.join(ROOT, 'android');

if (!fs.existsSync(ANDROID_DIR)) {
  console.error('android/ folder not found. Run `npx cap add android` first.');
  process.exit(1);
}

const propsPath = path.join(ANDROID_DIR, 'keystore.properties');
if (!fs.existsSync(propsPath)) {
  console.error('android/keystore.properties not found. Release signing requires a keystore.');
  process.exit(1);
}

const env = { ...process.env };
if (!env.JAVA_HOME) {
  const studioJbr = 'C:\\Program Files\\Android\\Android Studio\\jbr';
  if (fs.existsSync(studioJbr)) {
    env.JAVA_HOME = studioJbr;
    env.PATH = `${path.join(studioJbr, 'bin')};${env.PATH || ''}`;
  }
}

if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT && env.LOCALAPPDATA) {
  const defaultSdk = path.join(env.LOCALAPPDATA, 'Android', 'Sdk');
  if (fs.existsSync(defaultSdk)) {
    env.ANDROID_HOME = defaultSdk;
    env.ANDROID_SDK_ROOT = defaultSdk;
  }
}

const isWin = process.platform === 'win32';
const res = isWin
  ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'gradlew.bat bundleRelease assembleRelease --no-daemon'], {
      cwd: ANDROID_DIR,
      env,
      stdio: 'inherit'
    })
  : spawnSync('./gradlew', ['bundleRelease', 'assembleRelease', '--no-daemon'], {
      cwd: ANDROID_DIR,
      env,
      stdio: 'inherit'
    });

if (res.status !== 0) {
  process.exit(res.status || 1);
}

const aabPath = path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab');
const apkPath = path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
console.log(`\nSigned Play Store AAB: ${aabPath}`);
console.log(`Signed Release APK:    ${apkPath}`);
