# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Chủ cửa hàng / Quản trị viên (Admin / Owner):** Vận hành cửa hàng bán buôn, bán lẻ vật liệu xây dựng (VLXD), gạch men, thiết bị vệ sinh, kim khí và nội thất — trực tiếp kiểm soát doanh thu, giá vốn, tồn kho, sổ quỹ, công nợ khách hàng/nhà cung cấp, mẫu in và dữ liệu từng cơ sở.
- **Thu ngân / Nhân viên bán hàng (Cashier / Staff):** Làm việc trực tiếp tại quầy (Desktop POS) hoặc cơ động ngoài kho/công trình (Mobile POS) — lập hóa đơn nhanh, xử lý nhiều khách song song, làm phiếu đổi trả, thu nợ và gửi hóa đơn cho khách/thầu/thợ.

## Product Purpose

**EziSALE** là sản phẩm phần mềm Quản lý Bán hàng (POS), Kho, Công nợ và Sổ quỹ đa chi nhánh (multi-tenant) thương mại hóa cho các cửa hàng bán buôn và bán lẻ ngành vật liệu xây dựng (VLXD), gạch men, thiết bị vệ sinh và các ngành hàng có nghiệp vụ đổi trả – công nợ phức tạp.

Sản phẩm giải quyết hai mục tiêu sống còn trong vận hành thực tế:
1. **Tốc độ tác nghiệp tối đa** tại quầy (Desktop) lẫn trên điện thoại (Mobile): lên đơn, đổi trả, thu nợ nhanh với ít thao tác chạm và không có hộp thoại/bước thừa.
2. **Độ chính xác tài chính và tồn kho tuyệt đối**: quản lý công nợ hai chiều minh bạch (`Nợ cũ`, `Dư có`, bù trừ công nợ), kiểm soát đổi trả – điều chỉnh có lưu vết lịch sử (audit trail) và ngăn chặn tuyệt đối tình trạng sinh phiếu tạm rác.

## Positioning

Khác với các phần mềm POS bán lẻ thông thường vốn xử lý sơ sài phần công nợ và đổi trả, EziSALE được thiết kế chuyên sâu cho bài toán đặc thù của ngành VLXD và bán buôn:
- Hạch toán **công nợ hai chiều chuẩn xác ở mức số nguyên VNĐ** (tách bạch `Nợ phải thu` và `Dư có` / tiền khách chuyển thừa, bù trừ trực tiếp vào hóa đơn mới hoặc phiếu trả hàng).
- Hỗ trợ **số lượng thập phân** (m², mét, kg...), **đa đơn vị tính**, **đổi trả gắn theo hóa đơn gốc** (kiểm soát tồn có thể trả qua nhiều lần điều chỉnh/lineage) và **đơn đặt hàng có tiền cọc** tách biệt tồn kho.
- Vận hành song song **Desktop POS đa tab** và **Mobile POS responsive** trên nền tảng web, tích hợp xuất chứng từ Vector PDF chuẩn khổ A4/bill và chia sẻ nhanh qua Zalo.

## Operating Context

- **Tại quầy thu ngân (Desktop Web):** Xử lý song song nhiều tab hóa đơn bán hàng / phiếu trả hàng cho nhiều khách và chủ thầu cùng lúc; dùng bàn phím và phím tắt (`F3`, `F4`, `F8`, `F9`, `Esc`), in phiếu giao hàng / bảng kê công nợ trực tiếp.
- **Ngoài kho / hiện trường / di chuyển (Mobile Web):** Chủ cửa hàng và nhân viên tạo đơn, tra cứu công nợ, xử lý trả hàng, đối soát phiếu thu và gửi hóa đơn PDF qua Zalo trên điện thoại.
- **Quản trị đa chi nhánh (Multi-tenant):** Dữ liệu từng cửa hàng/cơ sở được cô lập hoàn toàn; phân quyền chặt giữa `Owner`, `Admin` và `Cashier` (thu ngân không được xem lợi nhuận, xóa chứng từ đã chốt hoặc chỉnh sửa dữ liệu nhạy cảm).
- **Quy trình phát triển:** Mọi thay đổi thử nghiệm và dữ liệu kiểm thử phải thực hiện trên môi trường local, tuyệt đối không tác động lên dữ liệu production của các cơ sở đang vận hành.

## Capabilities and Constraints

- **Ngôn ngữ & Thuật ngữ bắt buộc:** 100% tiếng Việt chuẩn ngành VLXD/POS (`Khách lẻ`, `Dư có`, `Nợ cũ`, `Công nợ`, `Đổi trả`, `Phiếu thu`, `Phiếu chi`, `Phiếu tạm`, `Trả nhanh`). Không trộn lẫn thuật ngữ tiếng Anh khó hiểu trong giao diện người dùng cuối.
- **Quy tắc toàn vẹn chứng từ & không sinh phiếu tạm rác:**
  - Mọi biến động tồn kho, công nợ khách hàng, công nợ nhà cung cấp và sổ quỹ bắt buộc phải gắn với chứng từ hợp lệ và có lưu vết điều chỉnh (`revision` / audit trail); hóa đơn đã hoàn tất không bị xóa mất dấu.
  - Khi đóng tab hóa đơn bán hàng hoặc phiếu trả hàng (cả trả theo hóa đơn lẫn trả nhanh): chỉ hiện hộp thoại xác nhận hủy nếu phiếu **đã có chỉnh sửa**; phiếu chưa chỉnh sửa đóng ngay không hỏi. Khi đóng phiếu, **tuyệt đối không để lại hay sinh ra phiếu tạm rác** trong hệ thống.
- **Độ chính xác kế toán:** Tiền tệ VNĐ tính toán chính xác bằng số nguyên (tránh sai số dấu phẩy động); số lượng hỗ trợ phần thập phân chuẩn xác theo ngành VLXD.
- **Định vị thương mại hóa (chưa chốt các chi tiết Go-To-Market):** Mô hình giá gói thuê bao, trang marketing/landing page công khai và bộ nhận diện mở rộng cho khách hàng ngoài vẫn đang mở (chưa xác nhận) — không tự bịa bảng giá, cam kết pháp lý hay lời chứng thực khách hàng.

## Brand Commitments

- **Tên sản phẩm:** EziSALE (logo chuẩn có sẵn tại `src/components/common/EziSaleLogo.tsx` và `public/`).
- **Giọng điệu sản phẩm:** Rõ ràng, dứt khoát, thực dụng theo ngôn ngữ cửa hàng Việt Nam — nút hành động gọi đúng tên việc làm, cảnh báo nêu rõ hệ quả trước khi hủy hoặc sửa số liệu tài chính.

## Evidence on Hand

- **Vận hành thực tế:** Đang vận hành tại 2 cơ sở thực tế (`CS01 — Chi nhánh Trung tâm`, `CS02 — Chi nhánh Thủ Đức`) với gần 3.000 chứng từ bán hàng, trả hàng và giao dịch công nợ.
- **Tài liệu & ảnh chụp hiện có trong repo:**
  - Tổng quan hệ thống: `README.md`
  - Tài liệu nghiệp vụ chi tiết: `README_NGHIEP_VU.md`
  - Quy tắc nghiệp vụ: `business_rules.md`
  - Ảnh chụp giao diện thực tế (Desktop & Mobile): `docs/images/01_pos_desktop.png` đến `docs/images/07_mobile_checkout_sheet.png`
  - Bộ kiểm thử tự động: `src/test/`
- **Dữ liệu chưa có (tuyệt đối không tự bịa):** Lời chứng thực (testimonials) công khai, bảng giá thương mại (pricing tiers), số liệu benchmark hay case study được phép công bố bên ngoài.

## Product Principles

1. **Chính xác tài chính trước mọi thứ:** Không đánh đổi tính đúng đắn của công nợ hai chiều, tồn kho, sổ quỹ và lịch sử chứng từ để lấy sự tiện lợi tạm thời.
2. **Không sinh dữ liệu rác và không hỏi thừa:** Chỉ xác nhận khi người dùng sắp mất dữ liệu đã nhập hoặc thực hiện thao tác ảnh hưởng tài chính; đóng tab sạch thì dọn sạch hoàn toàn.
3. **Tốc độ quầy bán là tiêu chuẩn mặc định:** Mọi luồng POS trên cả Desktop lẫn Mobile phải tối ưu cho thao tác lặp lại hàng trăm lần mỗi ngày — ngắn gọn, rõ trạng thái, không che khuất hay xuyên thấu thông tin.
4. **Một nghiệp vụ thống nhất trên mọi thiết bị:** Desktop và Mobile khác nhau về cách tương tác (phím tắt vs cảm ứng) nhưng phải tuân thủ cùng một quy tắc nghiệp vụ, kiểm tra dữ liệu và thuật ngữ tiếng Việt.
5. **Sẵn sàng mở rộng đa cửa hàng:** Giữ rõ ranh giới dữ liệu theo từng cơ sở và phân quyền vai trò chặt chẽ để triển khai an toàn cho nhiều cửa hàng VLXD bên ngoài.
