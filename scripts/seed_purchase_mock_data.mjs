import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// 1. Define Suppliers
const mockSuppliers = [
  {
    id: 'sup-000001',
    code: 'NCC001',
    name: 'Công ty TNHH Gạch Men & Gốm Sứ Thăng Long',
    phone: '028 3876 5432',
    email: 'thanglong.ceramics@griston.vn',
    address: 'Lô B2, KCN Vĩnh Lộc, Bình Chánh, TP. Hồ Chí Minh',
    note: 'Chuyên cung cấp gạch ốp lát 40x80, 60x60, 80x80 và gốm sứ CERAMICS GRISTON',
    companyName: 'Công ty TNHH Gạch Men & Gốm Sứ Thăng Long',
    taxCode: '0305678912',
    active: true,
    debt: 15500000,
    totalPurchases: 128000000,
    createdAt: '15/09/2026'
  },
  {
    id: 'sup-000002',
    code: 'NCC002',
    name: 'Công ty Cổ Phần Nhựa Quốc Tế Sơn Hà',
    phone: '028 3754 8888',
    email: 'kinhdoanh@sonha.com.vn',
    address: 'Số 292 Kinh Dương Vương, P. An Lạc, Q. Bình Tân, TP. HCM',
    companyName: 'Công ty Cổ Phần Quốc Tế Sơn Hà - CN Miền Nam',
    taxCode: '0101567890',
    note: 'Bồn nước inox, bồn nhựa SH 1000L, 2000L, máy nước nóng năng lượng mặt trời',
    active: true,
    debt: 24000000,
    totalPurchases: 185000000,
    createdAt: '20/09/2026'
  },
  {
    id: 'sup-000003',
    code: 'NCC003',
    name: 'Tổng Kho Thiết Bị Vệ Sinh & Sen Vòi Inox Hoàng Gia',
    phone: '0903 889 776',
    email: 'vattunha.hoanggia@gmail.com',
    address: '158/4 Tô Hiến Thành, Phường 15, Quận 10, TP. Hồ Chí Minh',
    companyName: 'Công ty TNHH Thương Mại Xây Dựng Hoàng Gia Phát',
    taxCode: '0312456781',
    note: 'V inox 1.5P, chậu rửa chén, vòi lavabo lạnh, sen tắm, móc áo inox 304',
    active: true,
    debt: 8200000,
    totalPurchases: 74500000,
    createdAt: '25/09/2026'
  },
  {
    id: 'sup-000004',
    code: 'NCC004',
    name: 'Nhà Máy Ngói Màu Nippon Gold & Đồng Tâm',
    phone: '0274 382 1234',
    email: 'contact@nippon-roof.vn',
    address: 'Đường số 3, KCN Sóng Thần 1, Dĩ An, Bình Dương',
    companyName: 'Công ty Cổ Phần Sản Xuất Vật Liệu Mái Nippon Gold',
    taxCode: '3701234567',
    note: 'Ngói màu Nippon NC, ngói nóc, ngói rìa, phụ kiện ngói chống thấm',
    active: true,
    debt: 0,
    totalPurchases: 92000000,
    createdAt: '01/10/2026'
  },
  {
    id: 'sup-000005',
    code: 'NCC005',
    name: 'Công ty TNHH Ống Nước & Phụ Kiện Nhựa Minh Hùng',
    phone: '028 3960 1122',
    email: 'sales@minhhungplastic.com',
    address: 'Lô C5-6 Cụm Công nghiệp Nhựa Đức Hòa Hạ, Long An',
    companyName: 'Công ty TNHH Nhựa Minh Hùng',
    taxCode: '1100789456',
    note: 'Ống PVC, co 8P, T cầu, lơ, van khóa nước các loại phi 21-114',
    active: true,
    debt: 5800000,
    totalPurchases: 68200000,
    createdAt: '05/10/2026'
  },
  {
    id: 'sup-000006',
    code: 'NCC006',
    name: 'Công ty TNHH Điện Máy & Quạt Trần Panasonic - Điện Quang',
    phone: '028 3822 9900',
    email: 'cskh@panasonic-lighting.vn',
    address: '121 Pasteur, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh',
    companyName: 'Công ty TNHH Thiết Bị Điện & Chiếu Sáng Đại Thành',
    taxCode: '0309988771',
    note: 'Quạt trần 3 cánh, 5 cánh, quạt hút thông gió, đèn LED trần',
    active: true,
    debt: 11500000,
    totalPurchases: 83400000,
    createdAt: '08/10/2026'
  },
  {
    id: 'sup-000007',
    code: 'NCC007',
    name: 'Doanh Nghiệp Gạch Men Đá Mờ Nhập Khẩu Ceramic Art',
    phone: '0918 223 344',
    email: 'ceramic.art@interior.com',
    address: '455 Lý Thường Kiệt, Phường 8, Quận Tân Bình, TP. Hồ Chí Minh',
    companyName: 'Công ty Cổ Phần Xuất Nhập Khẩu Ceramic Art',
    taxCode: '0316543210',
    note: 'Gạch 5050 MH, 6060 đen trơn, gạch thẻ trang trí cao cấp',
    active: true,
    debt: 0,
    totalPurchases: 56000000,
    createdAt: '10/10/2026'
  },
  {
    id: 'sup-000008',
    code: 'NCC008',
    name: 'Xưởng Phụ Kiện Sắt Thép & Sơn Chống Rỉ An Phát',
    phone: '028 3765 9999',
    email: 'satthepanphat@gmail.com',
    address: 'Ấp 3, Xã Vĩnh Lộc A, Huyện Bình Chánh, TP. Hồ Chí Minh',
    companyName: 'Hộ Kinh Doanh Xưởng Cơ Khí An Phát',
    taxCode: '8023456711',
    note: 'Ngừng giao dịch chuyển sang đơn vị mới từ T9/2026',
    active: false,
    debt: 0,
    totalPurchases: 19500000,
    createdAt: '01/08/2026'
  }
];

// 2. Define Purchase Orders
const mockPurchaseDocuments = [
  {
    id: 'pn-000001',
    code: 'PN000001',
    kind: 'purchase',
    status: 'completed',
    supplierId: 'sup-000001',
    supplierName: 'Công ty TNHH Gạch Men & Gốm Sứ Thăng Long',
    supplier: mockSuppliers[0],
    items: [
      {
        id: 'line-1',
        index: 1,
        productId: 'prod-200',
        code: 'SP000200',
        name: '4080 TRẮNG TL',
        unit: 'M',
        quantity: 120,
        price: 145000,
        basePrice: 145000,
        total: 17400000,
        note: 'Gạch loại 1'
      },
      {
        id: 'line-2',
        index: 2,
        productId: 'prod-199',
        code: 'SP000199',
        name: '8080 TRẮNG TL',
        unit: 'M',
        quantity: 80,
        price: 230000,
        basePrice: 230000,
        total: 18400000,
        note: 'Gạch bóng kính toàn phần'
      }
    ],
    paidAmount: 20300000,
    paymentMethod: 'cash',
    createdAt: '2026-10-18T08:30:00.000Z',
    completedAt: '2026-10-18T09:15:00.000Z',
    invoiceDate: '2026-10-18',
    note: 'Nhập đợt 1 công trình biệt thự Lovera Park'
  },
  {
    id: 'pn-000002',
    code: 'PN000002',
    kind: 'purchase',
    status: 'completed',
    supplierId: 'sup-000002',
    supplierName: 'Công ty Cổ Phần Nhựa Quốc Tế Sơn Hà',
    supplier: mockSuppliers[1],
    items: [
      {
        id: 'line-1',
        index: 1,
        productId: 'prod-193',
        code: 'SP000193',
        name: 'BỒN NHỰA SH 1000L N',
        unit: 'cái',
        quantity: 6,
        price: 2100000,
        basePrice: 2100000,
        total: 12600000,
        note: 'Bồn đứng nguyên đai'
      },
      {
        id: 'line-2',
        index: 2,
        productId: 'prod-194',
        code: 'SP000194',
        name: 'MANG RƯA CHEN',
        unit: 'cái',
        quantity: 15,
        price: 480000,
        basePrice: 480000,
        total: 7200000,
        note: 'Chậu inox 304 2 hộc'
      }
    ],
    paidAmount: 19800000,
    paymentMethod: 'bank',
    createdAt: '2026-10-19T10:00:00.000Z',
    completedAt: '2026-10-19T10:45:00.000Z',
    invoiceDate: '2026-10-19',
    note: 'Giao hàng đến kho số 2 trước 16h'
  },
  {
    id: 'pn-000003',
    code: 'PN000003',
    kind: 'purchase',
    status: 'completed',
    supplierId: 'sup-000003',
    supplierName: 'Tổng Kho Thiết Bị Vệ Sinh & Sen Vòi Inox Hoàng Gia',
    supplier: mockSuppliers[2],
    items: [
      {
        id: 'line-1',
        index: 1,
        productId: 'prod-203',
        code: 'SP000203',
        name: 'V INOX 1.5P',
        unit: 'CÂY',
        quantity: 50,
        price: 85000,
        basePrice: 85000,
        total: 4250000,
        note: 'Cây dài 2.5m sáng bóng'
      },
      {
        id: 'line-2',
        index: 2,
        productId: 'prod-191',
        code: 'SP000191',
        name: 'CHẬU + CHÂN',
        unit: 'BỘ',
        quantity: 10,
        price: 720000,
        basePrice: 720000,
        total: 7200000,
        note: 'Men nano chống bám bẩn'
      },
      {
        id: 'line-3',
        index: 3,
        productId: 'prod-190',
        code: 'SP000190',
        name: 'VOI LA BÔ LANH',
        unit: 'cái',
        quantity: 20,
        price: 180000,
        basePrice: 180000,
        total: 3600000,
        note: 'Lõi đồng mạ chrome'
      }
    ],
    paidAmount: 6850000,
    paymentMethod: 'cash',
    createdAt: '2026-10-20T14:15:00.000Z',
    completedAt: '2026-10-20T15:00:00.000Z',
    invoiceDate: '2026-10-20',
    note: 'Kèm phiếu bảo hành 24 tháng chính hãng'
  },
  {
    id: 'pn-000004',
    code: 'PN000004',
    kind: 'purchase',
    status: 'completed',
    supplierId: 'sup-000004',
    supplierName: 'Nhà Máy Ngói Màu Nippon Gold & Đồng Tâm',
    supplier: mockSuppliers[3],
    items: [
      {
        id: 'line-1',
        index: 1,
        productId: 'prod-195',
        code: 'SP000195',
        name: 'NGÓI NC-NIPPON',
        unit: 'V',
        quantity: 1500,
        price: 16500,
        basePrice: 16500,
        total: 24750000,
        note: 'Ngói màu xám lông chuột NC-04'
      }
    ],
    paidAmount: 24750000,
    paymentMethod: 'bank',
    createdAt: '2026-10-21T09:00:00.000Z',
    completedAt: '2026-10-21T09:40:00.000Z',
    invoiceDate: '2026-10-21',
    note: 'Xe tải 5 tấn giao hàng tận chân công trình'
  },
  {
    id: 'pn-000005',
    code: 'PN000005',
    kind: 'purchase',
    status: 'completed',
    supplierId: 'sup-000006',
    supplierName: 'Công ty TNHH Điện Máy & Quạt Trần Panasonic - Điện Quang',
    supplier: mockSuppliers[5],
    items: [
      {
        id: 'line-1',
        index: 1,
        productId: 'prod-201',
        code: 'SP000201',
        name: 'QUẠT TRẦN',
        unit: 'cái',
        quantity: 12,
        price: 960000,
        basePrice: 960000,
        total: 11520000,
        note: 'Quạt 3 cánh trắng kèm hộp số'
      }
    ],
    paidAmount: 20000,
    paymentMethod: 'cash',
    createdAt: '2026-10-22T11:20:00.000Z',
    completedAt: '2026-10-22T11:55:00.000Z',
    invoiceDate: '2026-10-22',
    note: 'Thanh toán đợt 1, còn nợ 11.500.000₫ hẹn cuối tháng chuyển khoản'
  },
  {
    id: 'pn-000006',
    code: 'PN000006',
    kind: 'purchase',
    status: 'draft',
    supplierId: 'sup-000005',
    supplierName: 'Công ty TNHH Ống Nước & Phụ Kiện Nhựa Minh Hùng',
    supplier: mockSuppliers[4],
    items: [
      {
        id: 'line-1',
        index: 1,
        productId: 'prod-198',
        code: 'SP000198',
        name: 'CO 8P',
        unit: 'cái',
        quantity: 200,
        price: 7500,
        basePrice: 7500,
        total: 1500000,
        note: 'Co nhựa PVC'
      },
      {
        id: 'line-2',
        index: 2,
        productId: 'prod-197',
        code: 'SP000197',
        name: 'T CẦU',
        unit: 'cái',
        quantity: 150,
        price: 12000,
        basePrice: 12000,
        total: 1800000,
        note: 'Tê cầu giảm áp'
      }
    ],
    paidAmount: 0,
    paymentMethod: 'cash',
    createdAt: '2026-10-23T07:30:00.000Z',
    invoiceDate: '2026-10-23',
    note: 'Dự thảo đặt hàng phụ kiện ống nước tuần 4 tháng 10'
  }
];

// 3. Define Purchase Returns
const mockPurchaseReturns = [
  {
    id: 'pnr-000001',
    code: 'THN000001',
    kind: 'purchase-return',
    status: 'completed',
    purchaseDocumentId: 'pn-000001',
    supplierId: 'sup-000001',
    supplierName: 'Công ty TNHH Gạch Men & Gốm Sứ Thăng Long',
    supplier: mockSuppliers[0],
    items: [
      {
        id: 'ret-line-1',
        index: 1,
        productId: 'prod-200',
        code: 'SP000200',
        name: '4080 TRẮNG TL',
        unit: 'M',
        quantity: 10,
        price: 145000,
        basePrice: 145000,
        total: 1450000,
        note: 'Gạch bị nứt góc 10 mét do xô lệch trong thùng'
      }
    ],
    total: 1450000,
    paidAmount: 1450000,
    paymentMethod: 'cash',
    createdAt: '2026-10-20T16:00:00.000Z',
    completedAt: '2026-10-20T16:30:00.000Z',
    note: 'NCC đồng ý trừ công nợ đợt 1'
  },
  {
    id: 'pnr-000002',
    code: 'THN000002',
    kind: 'purchase-return',
    status: 'completed',
    purchaseDocumentId: 'pn-000002',
    supplierId: 'sup-000002',
    supplierName: 'Công ty Cổ Phần Nhựa Quốc Tế Sơn Hà',
    supplier: mockSuppliers[1],
    items: [
      {
        id: 'ret-line-1',
        index: 1,
        productId: 'prod-194',
        code: 'SP000194',
        name: 'MANG RƯA CHEN',
        unit: 'cái',
        quantity: 2,
        price: 480000,
        basePrice: 480000,
        total: 960000,
        note: '2 chậu rửa chén bị móp mép viền inox'
      }
    ],
    total: 960000,
    paidAmount: 960000,
    paymentMethod: 'bank',
    createdAt: '2026-10-21T10:15:00.000Z',
    completedAt: '2026-10-21T10:45:00.000Z',
    note: 'Hoàn tiền qua tài khoản ngân hàng công ty'
  },
  {
    id: 'pnr-000003',
    code: 'THN000003',
    kind: 'purchase-return',
    status: 'completed',
    purchaseDocumentId: 'pn-000003',
    supplierId: 'sup-000003',
    supplierName: 'Tổng Kho Thiết Bị Vệ Sinh & Sen Vòi Inox Hoàng Gia',
    supplier: mockSuppliers[2],
    items: [
      {
        id: 'ret-line-1',
        index: 1,
        productId: 'prod-190',
        code: 'SP000190',
        name: 'VOI LA BÔ LANH',
        unit: 'cái',
        quantity: 3,
        price: 180000,
        basePrice: 180000,
        total: 540000,
        note: 'Thân vòi bị xước lớp mạ chrome'
      }
    ],
    total: 540000,
    paidAmount: 540000,
    paymentMethod: 'cash',
    createdAt: '2026-10-22T15:00:00.000Z',
    completedAt: '2026-10-22T15:20:00.000Z',
    note: 'Đã hoàn tiền mặt tại quầy'
  },
  {
    id: 'pnr-000004',
    code: 'THN000004',
    kind: 'purchase-return',
    status: 'draft',
    purchaseDocumentId: 'pn-000004',
    supplierId: 'sup-000004',
    supplierName: 'Nhà Máy Ngói Màu Nippon Gold & Đồng Tâm',
    supplier: mockSuppliers[3],
    items: [
      {
        id: 'ret-line-1',
        index: 1,
        productId: 'prod-195',
        code: 'SP000195',
        name: 'NGÓI NC-NIPPON',
        unit: 'V',
        quantity: 40,
        price: 16500,
        basePrice: 16500,
        total: 660000,
        note: 'Biên bản nghiệm thu phát hiện 40 viên ngói nứt rạn'
      }
    ],
    total: 660000,
    paidAmount: 0,
    paymentMethod: 'cash',
    createdAt: '2026-10-23T08:00:00.000Z',
    note: 'Chờ đại diện nhà máy kiểm tra và xác nhận biên bản đổi hàng'
  }
];

// 4. Update SQLite Databases (CS01.sqlite & banhang.sqlite)
function seedDatabase(dbPath) {
  if (!existsSync(dbPath)) return;
  console.log('Seeding SQLite database at:', dbPath);
  const db = new DatabaseSync(dbPath);

  try {
    db.exec('BEGIN IMMEDIATE');

    // Clear existing suppliers and purchase_documents
    db.exec('DELETE FROM suppliers;');
    db.exec('DELETE FROM purchase_documents;');

    // Insert suppliers
    const insertSupplier = db.prepare(`
      INSERT INTO suppliers (id, code, name, phone, email, address, note, payload_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const s of mockSuppliers) {
      insertSupplier.run(
        s.id,
        s.code,
        s.name,
        s.phone,
        s.email,
        s.address,
        s.note,
        JSON.stringify(s)
      );
    }

    // Insert purchase documents
    const insertPurchase = db.prepare(`
      INSERT INTO purchase_documents (id, code, status, supplier_id, supplier_name, created_at, completed_at, payload_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const p of mockPurchaseDocuments) {
      insertPurchase.run(
        p.id,
        p.code,
        p.status,
        p.supplierId,
        p.supplierName,
        p.createdAt,
        p.completedAt || '',
        JSON.stringify(p)
      );
    }

    // Update app_state snapshot_json
    const row = db.prepare('SELECT snapshot_json FROM app_state WHERE id = 1').get();
    if (row?.snapshot_json) {
      const snap = JSON.parse(row.snapshot_json);
      snap.suppliers = mockSuppliers;
      snap.purchaseDocuments = mockPurchaseDocuments;
      snap.purchaseReturnOrders = mockPurchaseReturns;
      snap.purchaseSequence = 6;
      snap.supplierSequence = 8;
      db.prepare('UPDATE app_state SET snapshot_json = ? WHERE id = 1').run(JSON.stringify(snap));
    }

    db.exec('COMMIT');
    console.log(`Successfully seeded ${mockSuppliers.length} suppliers, ${mockPurchaseDocuments.length} purchases, and ${mockPurchaseReturns.length} returns in ${dbPath}`);
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Error seeding ' + dbPath + ':', err);
  } finally {
    db.close();
  }
}

seedDatabase('.runtime-data/tenants/CS01.sqlite');
seedDatabase('.runtime-data/banhang.sqlite');

// 5. Update src/mocks/pos-core.dataset.json
const datasetPath = resolve('src/mocks/pos-core.dataset.json');
if (existsSync(datasetPath)) {
  const json = JSON.parse(readFileSync(datasetPath, 'utf8'));
  json.suppliers = mockSuppliers;
  json.purchaseDocuments = mockPurchaseDocuments;
  json.purchaseReturnOrders = mockPurchaseReturns;
  writeFileSync(datasetPath, JSON.stringify(json, null, 2), 'utf8');
  console.log('Successfully updated src/mocks/pos-core.dataset.json');
}

console.log('All mock data seeded successfully!');
