import { PrintTemplate, DEFAULT_PRINT_FONT_FAMILY } from '../types';

export const DEFAULT_PAYMENT_RECEIPT_TEMPLATE: PrintTemplate = {
  id: 'receipt-default',
  name: 'Phiếu thu tiền (Chuẩn phieuthu.xlsx)',
  documentKind: 'receipt',
  version: 5,
  fontFamily: DEFAULT_PRINT_FONT_FAMILY,
  page: {
    paperSize: 'A5',
    orientation: 'portrait',
    marginTopMm: 8,
    marginBottomMm: 8,
    marginLeftMm: 6,
    marginRightMm: 6
  },
  company: {
    name: 'EZISALE SHOWROOM THỦ ĐỨC',
    fontSizePt: 16,
    bold: true,
    align: 'left',
    details: 'HOTLINE BÁN HÀNG: 0902000201\n0902000202 (CSKH) - 0902000203 (KHO)\nĐC: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM',
    detailsFontSizePt: 10.5,
    visible: true
  },
  title: {
    text: 'PHIẾU THU',
    fontSizePt: 19,
    bold: true,
    align: 'center',
    visible: true
  },
  date: {
    prefix: 'Ngày:',
    fontSizePt: 11,
    align: 'center',
    visible: true
  },
  customerInfo: {
    fontSizePt: 11.5,
    labels: {
      name: 'Khách hàng:',
      address: 'Địa chỉ:',
      phone: 'Số điện thoại:'
    },
    visible: true
  },
  summary: {
    amountInWordsPrefix: 'Bằng chữ:',
    fontSizePt: 12,
    bold: true,
    visible: true
  },
  signatures: {
    buyerTitle: 'Người nộp tiền',
    sellerTitle: 'Người nhận tiền',
    subtitle: '(Ký, ghi rõ họ tên)',
    fontSizePt: 11,
    visible: true
  },
  elements: [
    { id: 'el-company', type: 'text', name: 'Tên công ty', text: 'EZISALE SHOWROOM THỦ ĐỨC', fontSize: 16, bold: true, visible: true },
    { id: 'el-details', type: 'text', name: 'Thông tin công ty', text: 'HOTLINE BÁN HÀNG: 0902000201\n0902000202 (CSKH) - 0902000203 (KHO)\nĐC: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM', fontSize: 10.5, visible: true },
    { id: 'el-title', type: 'text', name: 'Tiêu đề phiếu', text: 'PHIẾU THU', fontSize: 19, bold: true, textAlign: 'center', visible: true },
    { id: 'el-date', type: 'text', name: 'Ngày in', dataBinding: 'date', text: 'Ngày: {{date}}', fontSize: 11, textAlign: 'center', visible: true },
    { id: 'el-customer', type: 'container', name: 'Thông tin khách hàng', fontSize: 11.5, visible: true },
    { id: 'el-receipt-fields', type: 'container', name: 'Nội dung thu tiền', fontSize: 11.5, visible: true },
    { id: 'el-amount-words', type: 'text', name: 'Số tiền bằng chữ', dataBinding: 'amountInWords', fontSize: 12, bold: true, visible: true },
    { id: 'el-signatures', type: 'container', name: 'Chữ ký', fontSize: 11, visible: true }
  ]
};
