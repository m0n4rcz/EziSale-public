import { PrintTemplate, DEFAULT_PRINT_FONT_FAMILY } from '../types';

export const DEFAULT_DEBT_SUMMARY_TEMPLATE: PrintTemplate = {
  id: 'debt-summary-default',
  name: 'Báo cáo tổng hợp công nợ (Chuẩn baocaocongno.xlsx)',
  documentKind: 'debtSummary',
  version: 5,
  fontFamily: DEFAULT_PRINT_FONT_FAMILY,
  page: {
    paperSize: 'A4',
    orientation: 'landscape',
    marginTopMm: 10,
    marginBottomMm: 10,
    marginLeftMm: 10,
    marginRightMm: 10
  },
  company: {
    name: 'EZISALE SHOWROOM THỦ ĐỨC',
    fontSizePt: 16,
    bold: true,
    align: 'left',
    details: 'HOTLINE: 0902000201\nĐC: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM',
    detailsFontSizePt: 10.5,
    visible: true
  },
  title: {
    text: 'BÁO CÁO CÔNG NỢ',
    fontSizePt: 19,
    bold: true,
    align: 'center',
    visible: true
  },
  date: {
    prefix: 'Kỳ:',
    fontSizePt: 11,
    align: 'center',
    visible: true
  },
  table: {
    headerFontSizePt: 11.5,
    rowFontSizePt: 11,
    rowMinHeightPt: 24,
    totalLabelFontSizePt: 11.5,
    totalValueFontSizePt: 12,
    visible: true,
    columns: [
      { key: 'index', label: 'STT', widthPercent: 5.0, align: 'center', headerAlign: 'center', visible: true },
      { key: 'code', label: 'Mã KH', widthPercent: 11.0, align: 'center', headerAlign: 'center', visible: true },
      { key: 'name', label: 'Tên khách hàng', widthPercent: 25.0, align: 'left', headerAlign: 'center', visible: true },
      { key: 'phone', label: 'Điện thoại', widthPercent: 11.0, align: 'center', headerAlign: 'center', visible: true },
      { key: 'openingDebt', label: 'Nợ đầu kỳ', widthPercent: 12.0, align: 'right', headerAlign: 'center', visible: true },
      { key: 'salesIncrease', label: 'Phát sinh tăng', widthPercent: 12.0, align: 'right', headerAlign: 'center', visible: true },
      { key: 'debtDecrease', label: 'Phát sinh giảm', widthPercent: 12.0, align: 'right', headerAlign: 'center', visible: true },
      { key: 'closingDebt', label: 'Nợ cuối kỳ', widthPercent: 12.0, align: 'right', headerAlign: 'center', visible: true }
    ]
  },
  summary: {
    amountInWordsPrefix: 'Số tiền viết bằng chữ:',
    fontSizePt: 11.5,
    bold: true,
    visible: true
  },
  signatures: {
    buyerTitle: 'Người lập biểu',
    sellerTitle: 'Chủ cửa hàng / Quản lý',
    subtitle: '(Ký, họ tên)',
    fontSizePt: 11,
    visible: true
  },
  elements: [
    { id: 'el-company', type: 'text', name: 'Tên đơn vị', text: 'EZISALE SHOWROOM THỦ ĐỨC', fontSize: 16, bold: true, visible: true },
    { id: 'el-title', type: 'text', name: 'Tiêu đề báo cáo', text: 'BÁO CÁO CÔNG NỢ', fontSize: 19, bold: true, textAlign: 'center', visible: true },
    { id: 'el-table', type: 'table', name: 'Bảng tổng hợp công nợ khách hàng', tableType: 'summary', visible: true },
    { id: 'el-amount-words', type: 'text', name: 'Số tiền bằng chữ', dataBinding: 'amountInWords', fontSize: 11.5, bold: true, visible: true },
    { id: 'el-signatures', type: 'container', name: 'Chữ ký người lập & quản lý', fontSize: 11, visible: true }
  ]
};
