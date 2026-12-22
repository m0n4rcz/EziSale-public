import { PrintDocumentKind } from './types';

export function getMockPayloadForTemplate(kind: PrintDocumentKind): any {
  switch (kind) {
    case 'sales':
      return {
        date: '11/09/2026',
        invoiceDate: '11/09/2026',
        code: 'HD_TAM_609',
        documentCode: 'HD_TAM_609',
        customer: {
          name: 'A TUẤN 47 MẪU',
          address: 'KDC47 MẪU',
          phone: '0918331143'
        },
        documentNote: 'Giao hàng sau 17h',
        lines: [
          { index: 1, productName: 'KEO DÁN GẠCH', note: '', unit: 'BAO', quantity: 12323, unitPrice: 0, discountAmount: 0, lineTotal: 0 }
        ],
        summary: {
          totalLabel: 'CỘNG',
          linesTotal: 0,
          previousBalance: 3500000,
          discountAmount: 0,
          grandTotal: 0,
          paidAmount: 0,
          remainingBalance: 3500000,
          amountInWords: 'Không đồng'
        }
      };

    case 'return':
      return {
        date: '11/09/2026',
        invoiceDate: '11/09/2026',
        code: 'TH000128',
        customer: {
          name: 'ANH HÙNG (CÔNG TRÌNH VĨNH LỘC)',
          address: 'Ấp 4, Xã Vĩnh Lộc B, Huyện Bình Chánh, TP.HCM',
          phone: '0918331143'
        },
        documentNote: 'Đổi hàng do thừa số lượng',
        returnLines: [
          { index: 1, productName: 'GẠCH MEN OP TUONG 30X60 TRANG', note: 'Thừa trả lại', unit: 'Hộp', quantity: 12, unitPrice: 165000, discountAmount: 0, lineTotal: 1980000 },
          { index: 2, productName: 'KEO CHÀ RON WEBER COLOR CLASSIC', note: 'Nguyên bao', unit: 'Kg', quantity: 10, unitPrice: 32000, discountAmount: 0, lineTotal: 320000 }
        ],
        exchangeLines: [
          { index: 1, productName: 'GẠCH CERAMIC LÁT SÂN 40X40 CHỐNG TRƠN', note: 'Đổi mẫu sân', unit: 'Hộp', quantity: 15, unitPrice: 145000, discountAmount: 0, lineTotal: 2175000 }
        ],
        summary: {
          previousBalance: 5400000,
          returnTotal: 2300000,
          exchangeTotal: 2175000,
          difference: 125000,
          paidAmount: 0,
          remainingBalance: 5275000,
          amountInWords: 'Một trăm hai mươi lăm nghìn đồng'
        }
      };

    case 'receipt':
      return {
        date: '11/09/2026',
        createdAt: '11/09/2026 14:30',
        customer: {
          name: 'ĐẠI LÝ VẬT LIỆU XÂY DỰNG HOÀNG GIA',
          address: '124 Quốc Lộ 1A, Tân Kiên, Bình Chánh, TP.HCM',
          phone: '0903889977'
        },
        previousDebt: 45000000,
        amount: 25000000,
        remainingDebt: 20000000,
        note: 'Thu tiền thanh toán đợt 2 theo hóa đơn HD009210',
        amountInWords: 'Hai mươi lăm triệu đồng chẵn'
      };

    case 'quote':
      return {
        date: '11/09/2026',
        invoiceDate: '11/09/2026',
        customer: {
          name: 'ANH BẢO (THIẾT KẾ & THI CÔNG NỘI THẤT)',
          address: 'Khu Đô Thị Mizuki Park, Bình Hưng, Bình Chánh, TP.HCM',
          phone: '0988776655'
        },
        lines: [
          { index: 1, productName: 'GẠCH BÓNG KIẾNG TOÀN PHẦN 80X80 G88P28JM', note: 'Chính hãng', unit: 'Mét', quantity: 120, unitPrice: 320000, discountAmount: 0, lineTotal: 38400000 },
          { index: 2, productName: 'KEO DÁN GẠCH WEBER TAI 2IN1 20KG', note: 'Chuyên dụng', unit: 'Bao', quantity: 30, unitPrice: 245000, discountAmount: 150000, lineTotal: 7200000 },
          { index: 3, productName: 'KEO CHÀ RON KHÁNG BỤI WEBER COLOR SLIM', note: 'Trắng sứ', unit: 'Kg', quantity: 20, unitPrice: 45000, discountAmount: 0, lineTotal: 900000 }
        ],
        summary: {
          totalLabel: 'CỘNG',
          linesTotal: 46500000,
          previousDebt: 0,
          discountAmount: 150000,
          totalAmount: 46350000,
          paidAmount: 0,
          remainingDebt: 46350000,
          amountInWords: 'Bốn mươi sáu triệu ba trăm năm mươi nghìn đồng'
        }
      };

    case 'history':
      return {
        date: '11/09/2026',
        header: {
          customerName: 'A TUẤN 47 MẪU',
          address: 'Ấp 4, Xã Bình Chánh, Huyện Bình Chánh, TP.HCM',
          phone: '0918331143'
        },
        lines: [
          { index: 1, productName: 'KEO DÁN GẠCH WEBER TAI FIX 25KG', note: '11/09/2026', unit: 'M/6 V', quantity: 12333, unitPrice: 185000, discountAmount: 0, lineTotal: 2281605000 },
          { index: 2, productName: '[Trả hàng] GẠCH CERAMIC VIGLACERA 60X60', note: '11/09/2026', unit: 'Hộp', quantity: 5, unitPrice: 185000, discountAmount: 0, lineTotal: -925000 }
        ],
        summary: {
          totalLabel: 'CỘNG',
          linesTotal: 2280680000,
          amountInWords: 'Hai tỷ hai trăm tám mươi triệu sáu trăm tám mươi nghìn đồng'
        }
      };

    case 'debtStatement':
      return {
        fromDate: '01/08/2026',
        toDate: '31/08/2026',
        printDate: '31/08/2026',
        customer: {
          id: 'KH001057',
          code: 'KH001057',
          name: 'Ô TÔ VINFAST HÙNG SƠN',
          phone: '0933809294',
          address: 'QL50, Xã Bình Hưng, Huyện Bình Chánh, TP.HCM'
        },
        openingBalance: 15400000,
        closingBalance: 32850000,
        totalDebtIncrease: 42450000,
        totalDebtDecrease: 25000000,
        rows: [
          { date: '02/08/2026 09:30', documentCode: 'HD009101', description: 'Giao hàng đợt 1', unit: '', quantity: null, unitPrice: null, discount: 0, vat: null, finalPrice: null, lineTotal: null, debtIncrease: 18500000, debtDecrease: 0 },
          { rowKind: 'item', date: '', documentCode: '', productCode: 'SP000014', productName: 'GẠCH ỐP 80X80 G88P28JM', description: 'GẠCH ỐP 80X80 G88P28JM', unit: 'Mét', quantity: 50, unitPrice: 300000, discount: 0, vat: 0, finalPrice: 300000, lineTotal: 15000000, debtIncrease: null, debtDecrease: null },
          { date: '10/08/2026 15:00', documentCode: 'PT000450', description: 'Thanh toán tiền mặt qua ngân hàng', unit: '', quantity: null, unitPrice: null, discount: 0, vat: null, finalPrice: null, lineTotal: null, debtIncrease: 0, debtDecrease: 25000000 },
          { date: '22/08/2026 11:20', documentCode: 'HD009180', description: 'Giao hàng đợt 2 vật tư phụ', unit: '', quantity: null, unitPrice: null, discount: 0, vat: null, finalPrice: null, lineTotal: null, debtIncrease: 23950000, debtDecrease: 0 }
        ]
      };

    case 'debtSummary':
      return {
        fromDate: '01/08/2026',
        toDate: '31/08/2026',
        customers: [
          { index: 1, code: 'KH001057', name: 'Ô TÔ VINFAST HÙNG SƠN', phone: '0933809294', openingDebt: 15400000, salesIncrease: 42450000, debtDecrease: 25000000, closingDebt: 32850000 },
          { index: 2, code: 'KH001089', name: 'ANH HÙNG (CÔNG TRÌNH VĨNH LỘC)', phone: '0918331143', openingDebt: 8200000, salesIncrease: 12500000, debtDecrease: 15425000, closingDebt: 5275000 },
          { index: 3, code: 'KH000942', name: 'ĐẠI LÝ HOÀNG GIA', phone: '0903889977', openingDebt: 45000000, salesIncrease: 89000000, debtDecrease: 114000000, closingDebt: 20000000 }
        ],
        summary: {
          totalOpening: 68600000,
          totalIncrease: 143950000,
          totalDecrease: 154425000,
          totalClosing: 58125000,
          amountInWords: 'Năm mươi tám triệu một trăm hai mươi lăm nghìn đồng'
        }
      };
  }
}
