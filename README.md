# Khối chữ 3D

Công cụ làm chữ và logo 3D chạy ngay trong trình duyệt, không cần cài đặt. Gõ chữ hoặc thả SVG, ảnh vào, chọn phong cách rồi xuất ảnh hoặc video.

| | | | |
|---|---|---|---|
| ![Lá kim loại](thumbs/look-angel.jpg) | ![Cyber](thumbs/look-cyber.jpg) | ![Lửa](thumbs/look-flames.jpg) | ![Lông thú](thumbs/look-furry.jpg) |
| ![Vườn hoa](thumbs/look-grass.jpg) | ![Kính](thumbs/look-glass.jpg) | ![Sắt rỉ](thumbs/look-prust.jpg) | ![Khối băng](thumbs/look-iceblock.jpg) |

## Làm được gì

- **Khối:** độ dày, vát cạnh, bơm hơi, và uốn chữ thành vòng nhẫn, dải lụa, đường hầm, quả cầu.
- **Chất liệu:** kim loại, đá, băng, kính, lông, cỏ hoa, nhựa… chỉnh màu được và chồng được nhiều hoa văn.
- **Hiệu ứng:** lửa, plasma, khói, hơi lạnh, chất lỏng chảy, tuyết.
- **Chuyển động:** xoay, đường camera, ánh sáng chạy quanh chữ.
- **Xuất tệp:** PNG và WebM nền trong, MP4, MOV ProRes 4444, chuỗi PNG, tệp 3D.
- **Render thật:** dò tia sáng để ra ảnh tĩnh có phản chiếu và khúc xạ thật.

## Cần gì để chạy

Chrome hoặc Edge bản mới trên máy tính, có WebGL 2 và có mạng. Lông, cỏ hoa, lửa và Render thật cần card đồ hoạ khá.

Mẫu và font bạn thêm chỉ lưu trong trình duyệt của bạn, không gửi đi đâu. Xoá dữ liệu trình duyệt là mất.

## Chạy trên máy

Tải thư mục này về, mở Terminal ở đó rồi chạy:

```bash
python3 -m http.server 8124
```

Sau đó mở http://localhost:8124. Mở thẳng `index.html` sẽ không chạy, vì trình duyệt chặn tải mô-đun từ tệp.

## Nguồn

Texture trong `scan/` đã được đóng gói lại từ các bộ sau:

| Tệp | Nguồn | Giấy phép |
|---|---|---|
| boulder | Poly Haven, rock_boulder_dry | CC0 |
| lichen | Poly Haven, mossy_rock | CC0 |
| env-softbox | Poly Haven, studio_small_09 | CC0 |
| env-warm | Poly Haven, brown_photostudio_02 | CC0 |
| moss | ambientCG, Moss002 | CC0 |
| plant | ambientCG, Foliage001 và FlowerSet001 | CC0 |
| smudge | ambientCG, Metal048B | CC0 |
| brushed | ambientCG, Metal009 | CC0 |
| rust | ambientCG, Metal064 | CC0 |
| powder | ambientCG, Metal027 | CC0 |
| eroded | ambientCG, Metal018 | CC0 |
| corrode | ambientCG, Metal053C | CC0 |
| foil | ambientCG, Foil001 | CC0 |
| crumple | ambientCG, Foil003 và Metal050C | CC0 |
| peel | ambientCG, PaintedMetal013 | CC0 |
| chip | ambientCG, PaintedMetal004 | CC0 |
| ice | ambientCG, Ice003 | CC0 |
| snow | ambientCG, Snow005 | CC0 |
| marble | ambientCG, Marble016 | CC0 |
| jade | ambientCG, Onyx014 | CC0 |
| hoar | Wikimedia Commons, [Eisblumen an glasscheibe.JPG](https://commons.wikimedia.org/wiki/File:Eisblumen_an_glasscheibe.JPG) | Phạm vi công cộng |

Thư viện tải từ jsDelivr: [three.js](https://github.com/mrdoob/three.js) 0.172.0, [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) 0.7.8, [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) 0.0.23, [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) 5.1.5, đều dùng giấy phép MIT. Font chữ tải từ Google Fonts. Đừng tự nâng phiên bản three-gpu-pathtracer, vì `js/real.js` sửa trực tiếp mã của đúng bản này.
