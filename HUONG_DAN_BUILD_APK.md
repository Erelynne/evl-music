# Hướng dẫn xuất file `evl.apk` cho Android

Toàn bộ cấu hình Android (Capacitor + icon đĩa than + quyền phát nhạc nền WebView) đã được chuẩn bị sẵn trong thư mục này.

## Cách 1: Build APK miễn phí trên GitHub (Không cần cài Android Studio hay Java)

1. Tạo 1 repository mới trên [GitHub](https://github.com/new) (đặt tên là `evl-music`, chọn Public hoặc Private đều được).
2. Upload toàn bộ file và thư mục trong `evl-i` (bao gồm cả thư mục ẩn `.github/workflows/build-apk.yml`) lên repo đó.
3. Mở tab **Actions** trên GitHub → chọn workflow **Build evl Android APK** → đợi khoảng 2 phút chạy xong.
4. Cuộn xuống mục **Artifacts** và bấm tải **`evl-android-apk`** → giải nén lấy file **`evl.apk`** gửi cho bạn cài lên điện thoại Android!

## Cách 2: Build trực tiếp trên máy tính (nếu cậu có Node.js + Java 21 + Android SDK)

```bash
npm install
npm run android:init
cd android
./gradlew assembleDebug
```

File APK xuất ra nằm tại: `android/app/build/outputs/apk/debug/app-debug.apk`.

## Lưu ý nhỏ khi gửi cho bạn dùng thử trên Android
- **YouTube, SoundCloud, Audius (320 kbps) và file FLAC/MP3 trong máy** hoạt động mượt mà ngay khi cài APK.
- **Spotify Premium Web Playback SDK** yêu cầu Widevine DRM và callback `http://127.0.0.1:4173/`, nên trên Android WebView một số máy sẽ hạn chế Spotify Web Player — bạn của cậu có thể nghe thả ga qua YouTube / SoundCloud / Audius mà không cần tài khoản Premium.
