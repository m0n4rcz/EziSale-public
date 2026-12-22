/**
 * Template Schema & Default Configuration for Customer History Print Engine
 * Directly mapped from Template/lichsu.xlsx inspection
 */

import { DEFAULT_PRINT_FONT_FAMILY } from './types';

export interface TemplatePageConfig {
  paperSize: 'A5' | 'A4';
  orientation: 'portrait' | 'landscape';
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
}

export interface TemplateColumnDef {
  key: string;
  label: string;
  excelWidth: number;
  widthPercent: number;
  align: 'left' | 'center' | 'right';
  headerAlign: 'left' | 'center' | 'right';
}

export interface CustomerHistoryTemplateModel {
  id: string;
  name: string;
  version: number;
  fontFamily: string;
  page: TemplatePageConfig;
  company: {
    name: string;
    fontSizePt: number;
    bold: boolean;
    align: 'left' | 'center' | 'right';
    details: string;
    detailsFontSizePt: number;
  };
  title: {
    text: string;
    fontSizePt: number;
    bold: boolean;
    align: 'left' | 'center' | 'right';
  };
  date: {
    prefix: string;
    fontSizePt: number;
    align: 'left' | 'center' | 'right';
  };
  customerInfo: {
    fontSizePt: number;
    labels: {
      name: string;
      address: string;
      phone: string;
    };
  };
  table: {
    headerFontSizePt: number;
    rowFontSizePt: number;
    rowMinHeightPt: number;
    columns: TemplateColumnDef[];
    totalLabelFontSizePt: number;
    totalValueFontSizePt: number;
  };
  summary: {
    amountInWordsPrefix: string;
    fontSizePt: number;
    bold: boolean;
  };
  notes: {
    text: string;
    fontSizePt: number;
  };
  signatures: {
    buyerTitle: string;
    sellerTitle: string;
    subtitle: string;
    fontSizePt: number;
  };
}

export const DEFAULT_CUSTOMER_HISTORY_TEMPLATE: CustomerHistoryTemplateModel = {
  id: 'lichsu-default',
  name: 'Mẫu Lịch Sử Mua Hàng (Chuẩn lichsu.xlsx)',
  version: 5,
  fontFamily: DEFAULT_PRINT_FONT_FAMILY,
  page: {
    paperSize: 'A5',
    orientation: 'portrait',
    marginTopMm: 4,
    marginBottomMm: 4,
    marginLeftMm: 6,
    marginRightMm: 6
  },
  company: {
    name: 'EZISALE SHOWROOM THỦ ĐỨC',
    fontSizePt: 18,
    bold: true,
    align: 'left',
    details: 'HOTLINE BÁN HÀNG: 0902000201\n0902000202 (CSKH) - 0902000203 (KHO)\nĐC: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM',
    detailsFontSizePt: 11.5
  },
  title: {
    text: 'LỊCH SỬ MUA HÀNG',
    fontSizePt: 23,
    bold: true,
    align: 'center'
  },
  date: {
    prefix: 'Ngày:',
    fontSizePt: 12,
    align: 'center'
  },
  customerInfo: {
    fontSizePt: 14,
    labels: {
      name: 'Khách hàng:',
      address: 'Địa chỉ:',
      phone: 'Số điện thoại:'
    }
  },
  table: {
    headerFontSizePt: 13,
    rowFontSizePt: 12.5,
    rowMinHeightPt: 28,
    totalLabelFontSizePt: 13.5,
    totalValueFontSizePt: 13,
    columns: [
      { key: 'index', label: 'STT', excelWidth: 6.0, widthPercent: 4.5, align: 'center', headerAlign: 'center' },
      { key: 'productName', label: 'Tên Hàng', excelWidth: 18.89, widthPercent: 25.5, align: 'left', headerAlign: 'center' },
      { key: 'note', label: 'Ngày', excelWidth: 19.44, widthPercent: 15.5, align: 'center', headerAlign: 'center' },
      { key: 'unit', label: 'ĐVT', excelWidth: 8.0, widthPercent: 10.5, align: 'center', headerAlign: 'center' },
      { key: 'quantity', label: 'SL', excelWidth: 10.22, widthPercent: 8.0, align: 'right', headerAlign: 'center' },
      { key: 'unitPrice', label: 'Đơn giá', excelWidth: 17.78, widthPercent: 14.0, align: 'right', headerAlign: 'center' },
      { key: 'discount', label: 'CK', excelWidth: 7.44, widthPercent: 4.5, align: 'right', headerAlign: 'center' },
      { key: 'lineTotal', label: 'T.Tiền', excelWidth: 21.11, widthPercent: 17.5, align: 'right', headerAlign: 'center' }
    ]
  },
  summary: {
    amountInWordsPrefix: 'Viết bằng chữ:',
    fontSizePt: 13.5,
    bold: true
  },
  notes: {
    text: 'Lưu ý: Vui lòng kiểm tra hàng trước khi nhận hàng.\nĐổi hàng trong vòng 1 tháng (còn nguyên thùng).',
    fontSizePt: 12.5
  },
  signatures: {
    buyerTitle: 'Người mua hàng',
    sellerTitle: 'Người bán hàng',
    subtitle: '(Ký, ghi rõ họ tên)',
    fontSizePt: 13.5
  }
};
