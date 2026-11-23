# HomeHub React Native

Ứng dụng mobile dùng Expo/React Native cho dashboard nhà thông minh. Đây là giao diện chính trên điện thoại, được chia thành bốn tab: Tổng quan, Thiết bị, Tự động và An ninh.

## Chạy

```bash
cd mobile
npm install
WEB_HOST=0.0.0.0 npm --prefix .. start
# mở terminal thứ hai
EXPO_PUBLIC_MQTT_URL=ws://IP_MAY_CHAY_BROKER:5173/mqtt npx expo start --lan
```

Mở mục cài đặt trong app để đổi URL WebSocket hoặc `HOME_TOPIC`. Điện thoại và máy chạy broker phải cùng mạng Wi‑Fi. Không dùng `localhost` trên điện thoại; hãy dùng IP LAN hiện tại của máy chạy server (kiểm tra bằng `hostname -I`).

Sau khi server chạy, lấy mã ghép nối trong log dòng `Mã ghép nối demo`. Với Render, đặt `EXPO_PUBLIC_API_URL=https://ten-service.onrender.com` và `EXPO_PUBLIC_MQTT_URL=wss://ten-service.onrender.com/mqtt` trước khi chạy Expo.

Nếu Expo Go không mở được project, dùng `npx expo start --tunnel` hoặc kiểm tra điện thoại và máy tính đang cùng Wi‑Fi. Nếu app mở được nhưng báo chưa kết nối broker, hãy chắc chắn broker được chạy với `WEB_HOST=0.0.0.0`.

Tunnel cần gói ngrok toàn cục và có thể lỗi quyền npm. Khi đó ưu tiên LAN: chạy `npx expo start --lan`. Nếu bắt buộc dùng tunnel, cài bằng `sudo npm install --global @expo/ngrok@^4.1.0`, rồi chạy lại `npx expo start --tunnel`.
