// Capacitor native bootstrap bundled into dist-app/mocktest.bundle.js
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Network } from '@capacitor/network';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';

window.__MOCKOLA_CAPACITOR__ = {
  isNative: Capacitor.isNativePlatform(),
  platform: Capacitor.getPlatform(),
  App,
  Browser,
  Network,
  SplashScreen,
  StatusBar,
  Style,
  FirebaseAuthentication
};

import '../mock-test/mocktest.js';
