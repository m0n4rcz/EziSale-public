# EziSALE — Tài Liệu Tổng Quan Nghiệp Vụ Hệ Thống POS & Quản Lý Cửa Hàng

**EziSALE** là hệ thống phần mềm Quản lý Bán hàng (POS), Kho, Công nợ và Sổ quỹ hoạt động trên nền tảng Web (hỗ trợ cả Máy tính và Điện thoại). Hệ thống được thiết kế tối ưu cho các cửa hàng bán lẻ, bán buôn và đặc biệt phù hợp với các ngành hàng có nghiệp vụ công nợ – đổi trả phức tạp (như vật liệu xây dựng, gạch men, thiết bị vệ sinh, kim khí, nội thất...).

---

## 1. Phạm Vi & Đối Tượng Sử Dụng

- **Mô hình hỗ trợ:** Hoạt động độc lập cho từng cửa hàng hoặc vận hành đa chi nhánh (dữ liệu của mỗi cửa hàng được tách biệt hoàn toàn).
- **Thiết bị sử dụng:**
  - **Máy tính (Desktop POS):** Giao diện tối ưu cho thao tác nhanh bằng bàn phím tại quầy thu ngân.
  - **Điện thoại / Máy tính bảng (Mobile POS):** Giao diện gọn nhẹ giúp chủ cửa hàng hoặc nhân viên tạo đơn, tra cứu công nợ và chia sẻ hóa đơn mọi lúc mọi nơi.

---

## 2. Các Phân Hệ Nghiệp Vụ Chính

### 2.1. Bán Hàng Tại Quầy (POS)
- **Xử lý đa đơn song song:** Cho phép mở nhiều tab hóa đơn cùng lúc (nhiều khách mua hàng đồng thời mà không mất dữ liệu đang nhập).
- **Tìm kiếm & thao tác tốc độ cao:** Tìm sản phẩm theo tên, mã hàng hoặc mã vạch; hỗ trợ phím tắt nhanh (`F3` tìm hàng, `F4` tìm khách, `F8` in phiếu, `F9` thanh toán).
- **Hỗ trợ số lượng lẻ (thập phân) & đa đơn vị tính:** Phù hợp với hàng bán theo m², mét, kg, thùng/viên, bộ... tự động quy đổi theo đơn vị chuẩn.
- **Chính sách giá & chi phí linh hoạt:** Hỗ trợ nhiều bảng giá theo nhóm khách, chiết khấu theo từng dòng hàng hoặc tổng hóa đơn, phí giao hàng/bốc xếp và ghi chú đơn hàng.
- **Đa phương thức thanh toán:** Tiền mặt, chuyển khoản, thẻ hoặc kết hợp nhiều hình thức; tự động tính tiền thừa trả khách hoặc phần còn thiếu ghi vào công nợ.

### 2.2. Đơn Đặt Hàng & Tiền Cọc (Orders)
- Tạo đơn đặt trước hoặc báo giá cho khách **chưa làm thay đổi tồn kho**.
- Quản lý **tiền đặt cọc** riêng biệt và ghi nhận trực tiếp vào sổ quỹ.
- Khi giao hàng, chuyển đơn đặt hàng thành hóa đơn bán hàng chính thức: hệ thống tự động trừ tồn kho và khấu trừ số tiền khách đã đặt cọc.
- Hỗ trợ hủy đơn đặt hàng với tùy chọn hoàn lại tiền cọc hoặc ghi nhận giữ cọc minh bạch.

### 2.3. Đổi Trả Hàng & Điều Chỉnh Chứng Từ (Returns & Revisions)
- **Trả hàng linh hoạt:** Hỗ trợ trả hàng gắn theo hóa đơn gốc (kiểm soát số lượng tối đa có thể trả) hoặc trả hàng nhanh.
- **Đổi hàng trong cùng giao dịch:** Nhận hàng khách trả và xuất hàng mới trên cùng luồng xử lý, tự động cấn trừ giá trị chênh lệch.
- **Xử lý tài chính sau trả hàng:** Cho phép hoàn tiền mặt/chuyển khoản cho khách, hoặc tự động trừ thẳng vào công nợ hiện tại của khách.
- **Lưu vết điều chỉnh (Audit Trail):** Các hóa đơn đã hoàn tất không bị xóa mất dấu; mọi thao tác điều chỉnh hoặc hủy đơn đều tạo bản ghi lịch sử phiên bản, tự động hoàn kho và đảo ngược các bút toán công nợ/sổ quỹ liên quan.

### 2.4. Quản Lý Khách Hàng & Công Nợ Hai Chiều
- Lưu trữ đầy đủ thông tin khách hàng, lịch sử mua hàng, lịch sử trả hàng và lịch sử thanh toán.
- **Quản lý công nợ hai chiều (Net Balance):**
  - **Nợ phải thu:** Tự động tăng khi khách mua hàng chưa thanh toán đủ; giảm khi khách trả nợ hoặc trả hàng cấn trừ nợ.
  - **Dư có (Tiền thừa của khách):** Tự động ghi nhận khi khách chuyển thừa hoặc trả hàng có giá trị lớn hơn nợ; cho phép dùng số dư có này để thanh toán cho các đơn hàng sau chỉ bằng 1 thao tác.
- **Đối chiếu công nợ minh bạch:** Hiển thị và in trực tiếp số dư **Nợ cũ + Phát sinh mới − Đã thanh toán = Nợ mới** ngay trên phiếu giao hàng, phiếu thu và bảng kê công nợ.

### 2.5. Quản Lý Hàng Hóa, Kho & Kiểm Kho
- **Đa dạng loại sản phẩm:** Hỗ trợ hàng hóa vật lý (có quản lý tồn kho), dịch vụ (như công lắp đặt, vận chuyển — không trừ kho) và sản phẩm combo (tự động trừ kho các thành phần).
- **Quản lý tồn kho chặt chẽ:** Mọi thay đổi tồn kho đều phát sinh từ chứng từ hợp lệ (bán hàng, trả hàng, nhập hàng, kiểm kho) và lưu lại thẻ kho / lịch sử xuất – nhập – tồn chi tiết.
- **Tính giá vốn:** Tự động cập nhật giá vốn theo phương pháp bình quân gia quyền sau mỗi lần nhập hàng.
- **Cảnh báo tồn kho:** Thiết lập định mức tồn tối thiểu / tối đa để cảnh báo hàng sắp hết và gợi ý số lượng cần nhập.
- **Kiểm kho (Stocktake):** Nhập số lượng thực tế đếm được tại kho, hệ thống tự tính chênh lệch thừa/thiếu và tạo phiếu cân bằng kho có lưu lịch sử đối soát.

### 2.6. Nhập Hàng & Quản Lý Nhà Cung Cấp
- Tạo phiếu nhập hàng từ nhà cung cấp, tự động cộng tồn kho và tính lại giá vốn.
- Hỗ trợ tạo phiếu **trả hàng nhập** cho nhà cung cấp khi hàng lỗi/hỏng hoặc giao sai.
- Theo dõi công nợ phải trả nhà cung cấp, lịch sử nhập hàng và các đợt thanh toán cho nhà cung cấp.

### 2.7. Sổ Quỹ Thu – Chi (Cashbook)
- Tự động tổng hợp toàn bộ dòng tiền phát sinh từ hoạt động kinh doanh:
  - **Khoản thu:** Bán hàng, thu nợ khách hàng, nhận tiền cọc, thu khác.
  - **Khoản chi:** Thanh toán nhà cung cấp, hoàn tiền trả hàng cho khách, chi phí vận hành cửa hàng (mặt bằng, lương, điện nước, vận chuyển...).
- Theo dõi tồn quỹ theo thời gian thực và phân loại theo phương thức thanh toán (tiền mặt, ngân hàng...).

### 2.8. Báo Cáo & Tổng Quan Kinh Doanh
- **Màn hình Tổng quan (Dashboard):** Nắm nhanh doanh thu trong ngày/tháng, số lượng đơn hàng, tình hình công nợ và tồn quỹ.
- **Báo cáo chi tiết:** Thống kê doanh thu bán hàng, doanh thu thuần (sau trả hàng), lợi nhuận gộp ước tính, tình hình thu chi cuối ngày và đối soát ca làm việc.

### 2.9. Hệ Thống In Ấn & Chia Sẻ Chứng Từ
- Hỗ trợ đầy đủ các biểu mẫu cửa hàng cần dùng hằng ngày:
  - Hóa đơn bán hàng / Phiếu giao hàng
  - Phiếu báo giá
  - Phiếu thu / Phiếu thanh toán công nợ
  - Phiếu trả hàng
  - Bảng kê công nợ chi tiết theo khách hàng
- **Tùy biến mẫu in:** Quản trị viên có thể tự chỉnh sửa bố cục, thông tin cửa hàng và nội dung hiển thị trên mẫu in.
- **Xuất PDF & gửi nhanh qua tin nhắn:** Tạo file PDF sắc nét (khổ A4 / khổ giấy in bill) để tải xuống hoặc chia sẻ trực tiếp qua Zalo cho khách hàng, thợ, chủ thầu.

### 2.10. Phân Quyền Nhân Viên & Bảo Mật Nội Bộ
- Phân tách vai trò rõ ràng theo nguyên tắc kiểm soát nội bộ:
  - **Quản trị viên (Chủ cửa hàng):** Toàn quyền quản lý danh mục, giá vốn, báo cáo tài chính, sổ quỹ, công nợ, hủy/sửa chứng từ và tùy chỉnh mẫu in.
  - **Thu ngân / Nhân viên bán hàng:** Tập trung vào nghiệp vụ bán hàng, lập phiếu, tra cứu hàng hóa/khách hàng trong phạm vi được cấp phép; hạn chế các thao tác nhạy cảm như xóa dữ liệu, hủy hóa đơn đã chốt hoặc xem báo cáo lợi nhuận.

---

## 3. Luồng Nghiệp Vụ Cốt Lõi

```mermaid
flowchart LR
    A["Nhập hàng / Kho"] --> B["Bán hàng POS / Đơn đặt hàng"]
    B --> C{"Thanh toán"}
    C -->|Trả đủ| D["Sổ quỹ (Thu)"]
    C -->|Trả một phần / Chưa trả| E["Công nợ khách hàng"]
    E -->|Thu nợ / Cấn trừ| D
    B --> F["Đổi trả / Điều chỉnh"]
    F -->|Hoàn kho| A
    F -->|Hoàn tiền| D
    F -->|Trừ công nợ| E
    D --> G["Báo cáo & Đối soát"]
    E --> G
```

---

## 4. Nguyên Tắc Toàn Vẹn Dữ Liệu

1. **Chính xác tuyệt đối về tiền tệ:** Các phép tính tiền, chiết khấu, công nợ và sổ quỹ được xử lý chuẩn xác, tránh sai số làm tròn thập phân.
2. **Không chỉnh sửa ngầm số liệu tài chính:** Mọi thay đổi về tồn kho, công nợ khách hàng, công nợ nhà cung cấp và quỹ tiền mặt đều phải gắn với chứng từ cụ thể để dễ dàng kiểm tra, đối chiếu khi cần.
3. **Đồng bộ & sao lưu an toàn:** Dữ liệu của từng cửa hàng được lưu trữ độc lập và hỗ trợ sao lưu định kỳ nhằm hạn chế tối đa rủi ro mất dữ liệu trong quá trình vận hành.
