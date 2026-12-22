/**
 * Template Schema & Default Configuration for Customer History Print Engine
 * Directly mapped from Template/lichsu.xlsx inspection
 */

export const DEFAULT_CUSTOMER_HISTORY_TEMPLATE = {
  id: "lichsu-default",
  name: "Mẫu Lịch Sử Mua Hàng (Chuẩn lichsu.xlsx)",
  version: 5,
  fontFamily: "'Lexend', -apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"SF Pro Display\", \"SF Pro\", \"Inter\", \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif",
  page: {
    paperSize: "A4",
    orientation: "portrait",
    marginTopMm: 10.16,    // 0.4 inch
    marginBottomMm: 10.16, // 0.4 inch
    marginLeftMm: 7.62,    // 0.3 inch
    marginRightMm: 7.62     // 0.3 inch
  },
  company: {
    name: "EZISALE SHOWROOM THỦ ĐỨC",
    fontSizePt: 18,
    bold: true,
    align: "left",
    details: "HOTLINE BÁN HÀNG: 0902000201\n0902000202 (CSKH) - 0902000203 (KHO)\nĐC: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM",
    detailsFontSizePt: 11.5
  },
  title: {
    text: "LỊCH SỬ MUA HÀNG",
    fontSizePt: 23,
    bold: true,
    align: "center"
  },
  date: {
    prefix: "Ngày:",
    fontSizePt: 12,
    align: "center"
  },
  customerInfo: {
    fontSizePt: 14,
    labels: {
      name: "Khách hàng:",
      address: "Địa chỉ:",
      phone: "Số điện thoại:"
    }
  },
  table: {
    headerFontSizePt: 13,
    rowFontSizePt: 12.5,
    rowMinHeightPt: 28,
    totalLabelFontSizePt: 13.5,
    totalValueFontSizePt: 13,
    columns: [
      { key: "index", label: "STT", excelWidth: 6.0, widthPercent: 4.5, align: "center", headerAlign: "center" },
      { key: "productName", label: "Tên Hàng", excelWidth: 18.89, widthPercent: 25.5, align: "left", headerAlign: "center" },
      { key: "note", label: "Ngày", excelWidth: 19.44, widthPercent: 15.5, align: "center", headerAlign: "center" },
      { key: "unit", label: "ĐVT", excelWidth: 8.0, widthPercent: 10.5, align: "center", headerAlign: "center" },
      { key: "quantity", label: "SL", excelWidth: 10.22, widthPercent: 8.0, align: "right", headerAlign: "center" },
      { key: "unitPrice", label: "Đơn giá", excelWidth: 17.78, widthPercent: 14.0, align: "right", headerAlign: "center" },
      { key: "discount", label: "CK", excelWidth: 7.44, widthPercent: 4.5, align: "right", headerAlign: "center" },
      { key: "lineTotal", label: "T.Tiền", excelWidth: 21.11, widthPercent: 17.5, align: "right", headerAlign: "center" }
    ]
  },
  summary: {
    amountInWordsPrefix: "Viết bằng chữ:",
    fontSizePt: 13.5,
    bold: true
  },
  notes: {
    text: "Lưu ý: Vui lòng kiểm tra hàng trước khi nhận hàng.\nĐổi hàng trong vòng 1 tháng (còn nguyên thùng).",
    fontSizePt: 12.5
  },
  signatures: {
    buyerTitle: "Người mua hàng",
    sellerTitle: "Người bán hàng",
    subtitle: "(Ký, ghi rõ họ tên)",
    fontSizePt: 13.5
  }
};

export function getTenantCustomerHistoryTemplate(tenantCode = 'CS01', tenantName = '') {
  const norm = String(tenantCode || '').trim().toUpperCase();
  let company;
  if (norm === 'CS02') {
    company = {
      name: "EZISALE SHOWROOM THỦ ĐỨC",
      fontSizePt: 18,
      bold: true,
      align: "left",
      details: "HOTLINE BÁN HÀNG: 0902000201\n0902000202 (CSKH) - 0902000203 (KHO)\nĐC: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM",
      detailsFontSizePt: 11.5
    };
  } else if (norm === 'CS01' || !norm) {
    company = {
      name: "EZISALE SHOWROOM TRUNG TÂM",
      fontSizePt: 18,
      bold: true,
      align: "left",
      details: "HOTLINE BÁN HÀNG: 0901000101\n0901000102 (CSKH) - 0901000103 (KHO)\nĐC: 120 Nguyễn Huệ, Quận 1, TP.HCM",
      detailsFontSizePt: 11.5
    };
  } else {
    company = {
      name: (tenantName || `CƠ SỞ ${norm}`).toUpperCase(),
      fontSizePt: 18,
      bold: true,
      align: "left",
      details: "",
      detailsFontSizePt: 11.5
    };
  }
  return {
    ...DEFAULT_CUSTOMER_HISTORY_TEMPLATE,
    company
  };
}
