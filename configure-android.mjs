import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidMain = path.join(root, 'android', 'app', 'src', 'main');

if (!fs.existsSync(androidMain)) {
  console.error('android/app/src/main not found. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Update AndroidManifest.xml for smooth media playback & network access
const manifestPath = path.join(androidMain, 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  if (!manifest.includes('android:usesCleartextTraffic')) {
    manifest = manifest.replace(
      '<application',
      '<application\n        android:usesCleartextTraffic="true"\n        android:hardwareAccelerated="true"'
    );
  }
  if (!manifest.includes('android.permission.INTERNET')) {
    manifest = manifest.replace(
      '</manifest>',
      '    <uses-permission android:name="android.permission.INTERNET" />\n</manifest>'
    );
  }
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Updated AndroidManifest.xml');
}

// 2. Configure MainActivity.java so WebView allows autoplay audio & dark 2AM Chill bars
const mainActivityPath = path.join(androidMain, 'java', 'com', 'evl', 'music', 'MainActivity.java');
if (fs.existsSync(mainActivityPath)) {
  const customMainActivity = `package com.evl.music;

import android.graphics.Color;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.parseColor("#090d1a"));
        getWindow().setNavigationBarColor(Color.parseColor("#090d1a"));
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setDomStorageEnabled(true);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, customMainActivity, 'utf8');
  console.log('Updated MainActivity.java');
}

// 3. Apply custom evl vinyl + tonearm launcher icons
const icon512 = fs.existsSync(path.join(root, 'icon-512.png'))
  ? path.join(root, 'icon-512.png')
  : path.join(root, 'icons', 'icon-512.png');
const icon192 = fs.existsSync(path.join(root, 'icon-192.png'))
  ? path.join(root, 'icon-192.png')
  : path.join(root, 'icons', 'icon-192.png');
const resDir = path.join(androidMain, 'res');

if (fs.existsSync(icon512) && fs.existsSync(resDir)) {
  const mipmaps = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  for (const dir of mipmaps) {
    const targetDir = path.join(resDir, dir);
    if (!fs.existsSync(targetDir)) continue;
    const srcIcon = (dir === 'mipmap-mdpi' || dir === 'mipmap-hdpi') && fs.existsSync(icon192) ? icon192 : icon512;
    for (const fileName of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      fs.copyFileSync(srcIcon, path.join(targetDir, fileName));
    }
  }
  const icBgPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
  if (fs.existsSync(icBgPath)) {
    fs.writeFileSync(
      icBgPath,
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#090D1A</color>\n</resources>\n`,
      'utf8'
    );
  }
  console.log('Applied custom evl vinyl launcher icons');
}
