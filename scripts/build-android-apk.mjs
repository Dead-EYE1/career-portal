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
  ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'gradlew.bat assembleDebug --no-daemon'], {
      cwd: ANDROID_DIR,
      env,
      stdio: 'inherit'
    })
  : spawnSync('./gradlew', ['assembleDebug', '--no-daemon'], {
      cwd: ANDROID_DIR,
      env,
      stdio: 'inherit'
    });

if (res.status !== 0) {
  process.exit(res.status || 1);
}

const apkPath = path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
console.log(`\nDebug APK built at: ${apkPath}`);
