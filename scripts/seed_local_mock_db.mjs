/**
 * LOCAL-ONLY MOCK DATABASE SEEDER FOR EZISALE
 * -------------------------------------------
 * Strictly writes ONLY to local SQLite files under `.runtime-data/tenants/`.
 * Seeds isolated local SQLite tenant databases for localhost development and demos.
 *
 * Usage:
 *   node scripts/seed_local_mock_db.mjs
 */

import { existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import { PosDocumentsStore } from '../src/server/store/posDocuments.js';
import { saveRuntimeSnapshot } from '../src/server/store/runtimePersistence.js';

const ROOT_DIR = process.cwd();
const TENANTS_DIR = resolve(ROOT_DIR, '.runtime-data', 'tenants');
const BACKUPS_DIR = resolve(TENANTS_DIR, 'backups');

// Hard safety guard: never allow non-local paths
function assertLocalTenantPath(filePath) {
  const normalized = resolve(filePath);
  if (!normalized.startsWith(TENANTS_DIR) || !normalized.endsWith('.sqlite')) {
    throw new Error(`SAFETY_ABORT: Refusing to write outside local tenants dir: ${normalized}`);
  }
}

function readExistingSnapshot(dbPath) {
  if (!existsSync(dbPath)) return null;
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const row = db.prepare('SELECT snapshot_json FROM app_state WHERE id = 1').get();
    if (!row?.snapshot_json) return null;
    const raw = row.snapshot_json;
    const jsonStr = raw.startsWith('gz:')
      ? gunzipSync(Buffer.from(raw.slice(3), 'base64')).toString('utf8')
      : raw;
    return JSON.parse(jsonStr);
  } catch {
    return null;
  } finally {
    db.close();
  }
}

function backupTenantDbIfNeeded(code, dbPath) {
  if (!existsSync(dbPath)) return null;
  mkdirSync(BACKUPS_DIR, { recursive: true });
  const backupPath = resolve(BACKUPS_DIR, `${code}_pre_mock_2026-11-27.sqlite`);
  if (existsSync(backupPath)) {
    console.log(`[Backup] Pre-mock backup already exists: ${backupPath}`);
    return backupPath;
  }
  const db = new DatabaseSync(dbPath);
  try {
    const escaped = backupPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);
    console.log(`[Backup] Created clean backup: ${backupPath}`);
    return backupPath;
  } finally {
    db.close();
  }
}

function daysAgoIso(daysAgo, hour = 9, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function dateOnlyFromIso(iso) {
  return iso.slice(0, 10);
}

function buildTenantStaff(code) {
  if (code === 'CS01') {
    return [
      {
        id: 'staff-cs01-admin',
        code: 'admin_cs01',
        name: 'Quản trị viên (Chi nhánh Trung tâm)',
        role: 'admin',
        department: 'Quản lý',
        phone: '0901000101',
        status: 'active',
        password: process.env.CS01_ADMIN_PASSWORD || 'demo_cs01_pass',
        pin: process.env.CS01_ADMIN_PIN || '6868',
        createdAt: '2026-04-24T08:00:00.000Z'
      },
      {
        id: 'staff-cs01-cashier',
        code: 'cashier_cs01',
        name: 'Thu ngân (Chi nhánh Trung tâm)',
        role: 'cashier',
        department: 'Bán hàng',
        phone: '0901234567',
        status: 'active',
        password: process.env.CS01_CASHIER_PASSWORD || 'demo_cs01_pass',
        pin: process.env.CS01_CASHIER_PIN || '1111',
        createdAt: '2026-04-24T08:05:00.000Z'
      },
      {
        id: 'staff-cs01-003',
        code: 'nv_tuan',
        name: 'Lê Anh Tuấn',
        role: 'staff',
        department: 'Bán hàng',
        phone: '0938112233',
        status: 'active',
        password: '',
        pin: '1234',
        createdAt: '2026-08-10T08:00:00.000Z'
      },
      {
        id: 'staff-cs01-004',
        code: 'kho_hung',
        name: 'Phạm Quốc Hùng',
        role: 'staff',
        department: 'Kho vận',
        phone: '0977445566',
        status: 'active',
        password: '',
        pin: '2345',
        createdAt: '2026-09-01T08:00:00.000Z'
      }
    ];
  }

  return [
    {
      id: 'staff-cs02-admin',
      code: 'admin_cs02',
      name: 'Quản trị viên (Chi nhánh Thủ Đức)',
      role: 'admin',
      department: 'Quản lý',
      phone: '0902000201',
      status: 'active',
      password: process.env.CS02_ADMIN_PASSWORD || 'demo_cs02_pass',
      pin: process.env.CS02_ADMIN_PIN || '8686',
      createdAt: '2026-04-24T08:00:00.000Z'
    },
    {
      id: 'staff-cs02-cashier',
      code: 'cashier_cs02',
      name: 'Thu ngân (Chi nhánh Thủ Đức)',
      role: 'cashier',
      department: 'Bán hàng',
      phone: '0901234568',
      status: 'active',
      password: process.env.CS02_CASHIER_PASSWORD || 'demo_cs02_pass',
      pin: process.env.CS02_CASHIER_PIN || '2222',
      createdAt: '2026-04-24T08:05:00.000Z'
    },
    {
      id: 'staff-cs02-003',
      code: 'nv_linh',
      name: 'Trần Mỹ Linh',
      role: 'staff',
      department: 'Bán hàng',
      phone: '0912334455',
      status: 'active',
      password: '',
      pin: '3456',
      createdAt: '2026-08-15T08:00:00.000Z'
    }
  ];
}

// Helper: execute a store action and backdate all records created during that action
function runAtDate(store, isoDate, fn) {
  const prevDebtLen = store.customerDebtEntries.length;
  const prevSupDebtLen = store.supplierDebtEntries.length;
  const prevCashLen = store.cashbookEntries.length;
  const prevInvLen = store.inventoryMovements.length;
  const prevRetInvIds = new Set(store.returnableInvoices.map((r) => r.id));

  const result = fn();
  const dateOnly = dateOnlyFromIso(isoDate);

  for (let i = prevDebtLen; i < store.customerDebtEntries.length; i += 1) {
    store.customerDebtEntries[i].createdAt = isoDate;
  }
  for (let i = prevSupDebtLen; i < store.supplierDebtEntries.length; i += 1) {
    store.supplierDebtEntries[i].createdAt = isoDate;
  }
  for (let i = prevCashLen; i < store.cashbookEntries.length; i += 1) {
    store.cashbookEntries[i].createdAt = isoDate;
    if (store.cashbookEntries[i].date) {
      store.cashbookEntries[i].date = dateOnly;
    }
  }
  for (let i = prevInvLen; i < store.inventoryMovements.length; i += 1) {
    store.inventoryMovements[i].createdAt = isoDate;
  }
  for (const inv of store.returnableInvoices) {
    if (!prevRetInvIds.has(inv.id)) {
      inv.createdAt = isoDate;
      inv.completedAt = isoDate;
      if (inv.invoiceDate) inv.invoiceDate = dateOnly;
    }
  }

  if (result && typeof result === 'object' && result.id) {
    if (store.documents.has(result.id)) {
      const doc = store.documents.get(result.id);
      doc.createdAt = isoDate;
      if (doc.completedAt) doc.completedAt = isoDate;
      if (doc.invoiceDate) doc.invoiceDate = dateOnly;
    }
    if (store.purchaseDocuments.has(result.id)) {
      const doc = store.purchaseDocuments.get(result.id);
      doc.createdAt = isoDate;
      if (doc.completedAt) doc.completedAt = isoDate;
      if (doc.invoiceDate) doc.invoiceDate = dateOnly;
    }
    const pr = store.purchaseReturnOrders.find((x) => x.id === result.id);
    if (pr) {
      pr.createdAt = isoDate;
      if (pr.completedAt) pr.completedAt = isoDate;
    }
    const bo = store.businessOrders.find((x) => x.id === result.id);
    if (bo) {
      bo.createdAt = isoDate;
      if (bo.completedAt) bo.completedAt = isoDate;
    }
    const ic = store.inventoryChecks.find((x) => x.id === result.id);
    if (ic) {
      ic.createdAt = isoDate;
      if (ic.completedAt) ic.completedAt = isoDate;
    }
  }

  return result;
}

function buildLine(product, quantity, overridePrice = null, note = '') {
  const price = overridePrice ?? product.basePrice;
  return {
    productId: product.id,
    code: product.code,
    name: product.name,
    unit: product.unit,
    quantity,
    price,
    basePrice: product.basePrice,
    total: Math.round(quantity * price),
    note
  };
}

function seedTenant(code) {
  const isCS01 = code === 'CS01';
  const dbPath = resolve(TENANTS_DIR, `${code}.sqlite`);
  assertLocalTenantPath(dbPath);

  console.log(`\n==================================================`);
  console.log(`Seeding LOCAL tenant ${code} (${isCS01 ? 'Chi nhánh Trung tâm' : 'Chi nhánh Thủ Đức'})`);
  console.log(`Target: ${dbPath}`);
  console.log(`==================================================`);

  // 1. Backup existing local DB first
  backupTenantDbIfNeeded(code, dbPath);

  // 2. Preserve existing settings (including printTemplates!)
  const existingSnapshot = readExistingSnapshot(dbPath);
  const preservedSettings = existingSnapshot?.settings ?? {
    allowNegativeStock: true,
    requirePinForPos: true
  };

  // 3. Create clean in-memory PosDocumentsStore
  const store = new PosDocumentsStore({ seedDocuments: [], runtimeFilePath: resolve(TENANTS_DIR, `__tmp_${code}.json`) });
  store.persist = () => {}; // Batch persist once at the end

  const baseWarehouses = isCS01
    ? [
        { code: 'KHO_CHUNG', name: 'Kho chung', active: true, isDefault: true },
        { code: 'KHO_PHU', name: 'Kho vật tư số 2', active: true, isDefault: false }
      ]
    : [
        { code: 'KHO_CHUNG', name: 'Kho chung', active: true, isDefault: true },
        { code: 'KHO-CHINH', name: 'Kho chính Chi nhánh Thủ Đức', active: true, isDefault: false }
      ];

  store.hydrateFromSnapshot({
    version: 1,
    savedAt: new Date().toISOString(),
    revision: 1,
    customers: [],
    products: [],
    suppliers: [],
    returnableInvoices: [],
    completedSalesInvoices: [],
    purchaseReturnOrders: [],
    documents: [],
    purchaseDocuments: [],
    customerDebtEntries: [],
    supplierDebtEntries: [],
    cashbookEntries: [],
    cashbookSequence: 0,
    cancelledCustomerPayments: [],
    paymentAuditLogs: [],
    businessOrders: [],
    staff: buildTenantStaff(code),
    warehouses: baseWarehouses,
    settings: preservedSettings,
    notifications: [],
    inventoryChecks: [],
    inventorySnapshots: [],
    inventoryMovements: [],
    sequence: 0,
    purchaseSequence: 0,
    customerSequence: 0,
    productSequence: 0,
    paymentSequence: 0,
    supplierSequence: 0
  });

  // 4. Create Products (26 realistic VLXD / Thiết bị vệ sinh / Nội thất products)
  const productSpecs = [
    // Gạch ốp lát
    { code: 'SP0001', name: 'Gạch bóng kính 80x80 Trắng Vân Mây TL', unit: 'M', category: 'Gạch ốp lát', costPrice: 215000, basePrice: 265000, stockOnHand: 0 },
    { code: 'SP0002', name: 'Gạch ốp tường 40x80 Trắng Men Bóng TL', unit: 'M', category: 'Gạch ốp lát', costPrice: 138000, basePrice: 175000, stockOnHand: 0 },
    { code: 'SP0003', name: 'Gạch lát nền 60x60 Đá Mờ Xám Xi Măng', unit: 'M', category: 'Gạch ốp lát', costPrice: 148000, basePrice: 189000, stockOnHand: 0 },
    { code: 'SP0004', name: 'Gạch giả gỗ 15x80 Sồi Tự Nhiên', unit: 'M', category: 'Gạch ốp lát', costPrice: 162000, basePrice: 210000, stockOnHand: 0 },
    { code: 'SP0005', name: 'Gạch chống trơn sân vườn 50x50 Đá Sỏi', unit: 'M', category: 'Gạch ốp lát', costPrice: 112000, basePrice: 145000, stockOnHand: 0 },
    { code: 'SP0006', name: 'Gạch thẻ trang trí 7.5x30 Trắng Vát Cạnh', unit: 'Thùng', category: 'Gạch ốp lát', costPrice: 195000, basePrice: 245000, stockOnHand: 0 },

    // Thiết bị vệ sinh
    { code: 'SP0007', name: 'Bồn cầu liền khối Men Nano Viglacera V39', unit: 'Bộ', category: 'Thiết bị vệ sinh', costPrice: 2450000, basePrice: 3150000, stockOnHand: 0 },
    { code: 'SP0008', name: 'Chậu Lavabo đặt bàn + Chân đứng Men Sứ', unit: 'Bộ', category: 'Thiết bị vệ sinh', costPrice: 680000, basePrice: 890000, stockOnHand: 0 },
    { code: 'SP0009', name: 'Vòi Lavabo Lạnh Lõi Đồng Mạ Chrome', unit: 'Cái', category: 'Thiết bị vệ sinh', costPrice: 175000, basePrice: 245000, stockOnHand: 0 },
    { code: 'SP0010', name: 'Sen cây tắm đứng Nóng Lạnh Inox 304', unit: 'Bộ', category: 'Thiết bị vệ sinh', costPrice: 1180000, basePrice: 1590000, stockOnHand: 0 },
    { code: 'SP0011', name: 'Chậu rửa chén Inox 304 2 hộc đúc nguyên khối', unit: 'Cái', category: 'Thiết bị vệ sinh', costPrice: 1050000, basePrice: 1420000, stockOnHand: 0 },
    { code: 'SP0012', name: 'Gương phòng tắm LED cảm ứng 60x80', unit: 'Cái', category: 'Thiết bị vệ sinh', costPrice: 520000, basePrice: 720000, stockOnHand: 0 },

    // Bồn nước & Năng lượng
    { code: 'SP0013', name: 'Bồn nhựa Sơn Hà 1000L Đứng Chính Hãng', unit: 'Cái', category: 'Bồn nước & Máy NLMT', costPrice: 2050000, basePrice: 2550000, stockOnHand: 0 },
    { code: 'SP0014', name: 'Bồn Inox Sơn Hà 1500L Ngang SUS304', unit: 'Cái', category: 'Bồn nước & Máy NLMT', costPrice: 4350000, basePrice: 5190000, stockOnHand: 0 },
    { code: 'SP0015', name: 'Máy nước nóng NLMT 180L 18 ống chân không', unit: 'Bộ', category: 'Bồn nước & Máy NLMT', costPrice: 5600000, basePrice: 6850000, stockOnHand: 0 },

    // Ngói & Mái
    { code: 'SP0016', name: 'Ngói màu Nippon NC-04 Xám Lông Chuột', unit: 'Viên', category: 'Ngói & Vật liệu mái', costPrice: 16000, basePrice: 21500, stockOnHand: 0 },
    { code: 'SP0017', name: 'Ngói nóc Nippon cùng màu chống thấm', unit: 'Viên', category: 'Ngói & Vật liệu mái', costPrice: 28000, basePrice: 38000, stockOnHand: 0 },

    // Ống nước & Phụ kiện
    { code: 'SP0018', name: 'Ống nhựa PVC Bình Minh Phi 90 dài 4m', unit: 'Cây', category: 'Ống nước & Phụ kiện', costPrice: 142000, basePrice: 185000, stockOnHand: 0 },
    { code: 'SP0019', name: 'Ống nhựa PVC Bình Minh Phi 27 dài 4m', unit: 'Cây', category: 'Ống nước & Phụ kiện', costPrice: 29000, basePrice: 39000, stockOnHand: 0 },
    { code: 'SP0020', name: 'Co nhựa PVC 90 độ Phi 60 Minh Hùng', unit: 'Cái', category: 'Ống nước & Phụ kiện', costPrice: 7500, basePrice: 12000, stockOnHand: 0 },
    { code: 'SP0021', name: 'Tê cầu PVC giảm áp Phi 90/60', unit: 'Cái', category: 'Ống nước & Phụ kiện', costPrice: 12000, basePrice: 18000, stockOnHand: 0 },
    { code: 'SP0022', name: 'Van khóa nước đồng thau Phi 27 Miha', unit: 'Cái', category: 'Ống nước & Phụ kiện', costPrice: 62000, basePrice: 88000, stockOnHand: 0 },

    // Thiết bị điện & Vật tư phụ
    { code: 'SP0023', name: 'Quạt trần Panasonic 3 cánh F-60MZ2', unit: 'Cái', category: 'Thiết bị điện', costPrice: 950000, basePrice: 1250000, stockOnHand: 0 },
    { code: 'SP0024', name: 'Đèn LED âm trần 9W 3 chế độ Điện Quang', unit: 'Cái', category: 'Thiết bị điện', costPrice: 48000, basePrice: 75000, stockOnHand: 0 },
    { code: 'SP0025', name: 'Keo dán gạch Weber.tai Vis bao 25kg', unit: 'Bao', category: 'Vật tư phụ', costPrice: 132000, basePrice: 170000, stockOnHand: 0 },
    { code: 'SP0026', name: 'Nẹp V Inox 304 1.5P dài 2.5m (Hàng bán chạy)', unit: 'Cây', category: 'Vật tư phụ', costPrice: 82000, basePrice: 115000, stockOnHand: 0 }
  ];

  // For CS02, slightly adjust prices so the two tenants are visually distinct
  const products = productSpecs.map((spec) =>
    store.createProduct({
      ...spec,
      basePrice: isCS01 ? spec.basePrice : Math.round(spec.basePrice * 1.02 / 500) * 500
    })
  );

  // 5. Create Suppliers (8 suppliers: 7 active, 1 inactive)
  const supplierSpecs = [
    {
      code: 'NCC001',
      name: 'Công ty TNHH Gạch Men & Gốm Sứ Thăng Long',
      phone: '028 3876 5432',
      email: 'thanglong.ceramics@griston.vn',
      address: 'Lô B2, KCN Vĩnh Lộc, Bình Chánh, TP. HCM',
      companyName: 'Công ty TNHH Gạch Men & Gốm Sứ Thăng Long',
      taxCode: '0305678912',
      note: 'Chuyên gạch ốp lát 40x80, 60x60, 80x80 loại 1',
      active: true
    },
    {
      code: 'NCC002',
      name: 'Công ty CP Quốc Tế Sơn Hà - CN Miền Nam',
      phone: '028 3754 8888',
      email: 'kinhdoanh@sonha.com.vn',
      address: '292 Kinh Dương Vương, Bình Tân, TP. HCM',
      companyName: 'Công ty Cổ Phần Quốc Tế Sơn Hà',
      taxCode: '0101567890',
      note: 'Bồn nhựa, bồn inox, máy năng lượng mặt trời',
      active: true
    },
    {
      code: 'NCC003',
      name: 'Tổng Kho Thiết Bị Vệ Sinh Hoàng Gia Phát',
      phone: '0903 889 776',
      email: 'sales@hoanggiaphat.vn',
      address: '158/4 Tô Hiến Thành, Quận 10, TP. HCM',
      companyName: 'Công ty TNHH TM XD Hoàng Gia Phát',
      taxCode: '0312456781',
      note: 'Bồn cầu, lavabo, sen cây, chậu rửa chén inox 304',
      active: true
    },
    {
      code: 'NCC004',
      name: 'Nhà Máy Ngói Màu Nippon Gold Bình Dương',
      phone: '0274 382 1234',
      email: 'contact@nippon-roof.vn',
      address: 'Đường số 3, KCN Sóng Thần 1, Dĩ An, Bình Dương',
      companyName: 'Công ty CP SX Vật Liệu Mái Nippon Gold',
      taxCode: '3701234567',
      note: 'Ngói màu Nippon NC, ngói nóc, phụ kiện mái',
      active: true
    },
    {
      code: 'NCC005',
      name: 'Công ty TNHH Ống Nước Nhựa Minh Hùng - Bình Minh',
      phone: '028 3960 1122',
      email: 'sales@minhhungplastic.com',
      address: 'Cụm CN Nhựa Đức Hòa Hạ, Long An',
      companyName: 'Công ty TNHH Nhựa Minh Hùng',
      taxCode: '1100789456',
      note: 'Ống PVC phi 21-114, co, tê, van đồng',
      active: true
    },
    {
      code: 'NCC006',
      name: 'Công ty TNHH Điện Máy Panasonic - Điện Quang',
      phone: '028 3822 9900',
      email: 'cskh@panasonic-lighting.vn',
      address: '121 Pasteur, Quận 3, TP. HCM',
      companyName: 'Công ty TNHH Thiết Bị Điện Đại Thành',
      taxCode: '0309988771',
      note: 'Quạt trần, đèn LED âm trần, công tắc ổ cắm',
      active: true
    },
    {
      code: 'NCC007',
      name: 'Đại Lý Keo Dán Gạch & Phụ Kiện Weber Sài Gòn',
      phone: '0918 223 344',
      email: 'order@webersaigon.vn',
      address: '455 Lý Thường Kiệt, Tân Bình, TP. HCM',
      companyName: 'Công ty TNHH Vật Tư Xây Dựng Sài Gòn',
      taxCode: '0316543210',
      note: 'Keo dán gạch, keo chà ron, nẹp inox 304',
      active: true
    },
    {
      code: 'NCC008',
      name: 'Xưởng Cơ Khí & Phụ Kiện An Phát (Ngừng GD)',
      phone: '028 3765 9999',
      email: 'anphat@gmail.com',
      address: 'Vĩnh Lộc A, Bình Chánh, TP. HCM',
      companyName: 'Hộ Kinh Doanh An Phát',
      taxCode: '8023456711',
      note: 'Tạm ngưng nhập hàng từ T10/2026',
      active: false
    }
  ];

  const suppliers = supplierSpecs.map((spec) => store.createSupplier(spec));

  // 6. Create Customers (16 diverse customers: contractors, dealers, retail, inactive)
  const customerSpecs = isCS01
    ? [
        { code: 'KH0001', name: 'Anh Hùng - Thầu Xây Dựng Bình Chánh', phone: '0909 112 233', address: 'Ấp 2, Bình Hưng, Bình Chánh, TP. HCM', note: 'Thầu lớn, hay lấy gạch và thiết bị vệ sinh công nợ gối đầu' },
        { code: 'KH0002', name: 'Chị Lan - Nội Thất Nhà Đẹp Quận 7', phone: '0913 445 566', address: '214 Nguyễn Thị Thập, Quận 7, TP. HCM', note: 'Chuyên lấy bồn cầu, lavabo, gương LED' },
        { code: 'KH0003', name: 'Công ty XD An Khang Phát', phone: '028 3890 1234', address: '88 Lê Văn Lương, Nhà Bè, TP. HCM', note: 'Xuất hóa đơn công trình, thanh toán chuyển khoản' },
        { code: 'KH0004', name: 'Anh Minh - Cửa Hàng VLXD Minh Tâm', phone: '0988 776 655', address: 'QL50, Cần Giuộc, Long An', note: 'Đại lý tuyến dưới, lấy sỉ ống nước và ngói' },
        { code: 'KH0005', name: 'Chú Bảy - Công Trình Biệt Thự Lovera', phone: '0903 554 433', address: 'KDC Lovera Park, Phong Phú, Bình Chánh', note: 'Khách đặt cọc trước khi giao gạch' },
        { code: 'KH0006', name: 'Chị Thảo - Sửa Nhà Tân Phú', phone: '0932 887 799', address: '45 Lũy Bán Bích, Tân Phú, TP. HCM', note: 'Khách lẻ thân thiết, hay thanh toán tiền mặt' },
        { code: 'KH0007', name: 'Anh Dũng - Điện Nước Dũng Phát', phone: '0976 221 100', address: '120 Tỉnh Lộ 10, Bình Tân, TP. HCM', note: 'Thợ điện nước chuyên lấy ống PVC, van, quạt trần' },
        { code: 'KH0008', name: 'Công ty Thiết Kế Kiến Trúc Sao Việt', phone: '0908 665 544', address: '12 Nguyễn Hữu Cảnh, Bình Thạnh, TP. HCM', note: 'Công trình cao cấp, yêu cầu kiểm kỹ hàng trước khi giao' },
        { code: 'KH0009', name: 'Anh Hoàng - Nhà Trọ Long An', phone: '0919 332 211', address: 'Đức Hòa, Long An', note: 'Lấy gạch 60x60 và thiết bị vệ sinh số lượng lớn' },
        { code: 'KH0010', name: 'Chị Ngọc - Quán Cà Phê Sân Vườn', phone: '0945 998 877', address: '310 Phạm Hùng, Quận 8, TP. HCM', note: 'Gạch sân vườn và đèn LED' },
        { code: 'KH0011', name: 'Anh Tài - Thầu Mái Ngói Củ Chi', phone: '0966 123 456', address: 'Tân Thông Hội, Củ Chi, TP. HCM', note: 'Chuyên ngói Nippon và phụ kiện mái' },
        { code: 'KH0012', name: 'Cô Tư - Khách Công Trình Quận 6', phone: '0902 654 321', address: '78 Hậu Giang, Quận 6, TP. HCM', note: 'Thanh toán đủ khi nhận hàng' },
        { code: 'KH0013', name: 'Anh Khánh - Xưởng Nhôm Kính Khánh Hòa', phone: '0937 111 222', address: 'KCN Tân Tạo, Bình Tân, TP. HCM', note: 'Khách có tiền cọc dư để trừ dần' },
        { code: 'KH0014', name: 'Chị Mai - Chuỗi Căn Hộ Mini Gò Vấp', phone: '0983 444 555', address: '512 Quang Trung, Gò Vấp, TP. HCM', note: 'Mua định kỳ hàng tháng' },
        { code: 'KH0015', name: 'Anh Phúc - Khách Cũ (Tạm ngưng)', phone: '0901 000 999', address: 'Quận 12, TP. HCM', note: 'Chuyển tỉnh, tạm ngưng giao dịch' }
      ]
    : [
        { code: 'KH0001', name: 'Anh Khoa - Thầu Xây Dựng Thủ Đức', phone: '0908 111 222', address: '125 Võ Văn Ngân, TP. Thủ Đức', note: 'Khách công trình lớn tại Thủ Đức' },
        { code: 'KH0002', name: 'Chị Hạnh - Showroom Nội Thất Dĩ An', phone: '0914 222 333', address: '89 Nguyễn An Ninh, Dĩ An, Bình Dương', note: 'Lấy sỉ gạch và thiết bị vệ sinh' },
        { code: 'KH0003', name: 'Công ty XD Đăng Quang', phone: '0274 377 8899', address: 'KCN VSIP 1, Thuận An, Bình Dương', note: 'Công nợ 30 ngày, chuyển khoản' },
        { code: 'KH0004', name: 'Anh Bảo - Điện Nước Bảo Long', phone: '0977 333 444', address: '42 Kha Vạn Cân, Thủ Đức', note: 'Thợ điện nước quen thuộc' },
        { code: 'KH0005', name: 'Chị Vy - Biệt Thự Thảo Điền', phone: '0933 444 555', address: '18 Xuân Thủy, Thảo Điền, Thủ Đức', note: 'Khách đặt cọc trước' },
        { code: 'KH0006', name: 'Anh Sơn - VLXD Biên Hòa', phone: '0989 555 666', address: '102 Phạm Văn Thuận, Biên Hòa, Đồng Nai', note: 'Đại lý tuyến Đồng Nai' },
        { code: 'KH0007', name: 'Chú Sáu - Nhà Vườn Củ Chi', phone: '0905 666 777', address: 'Bình Mỹ, Củ Chi, TP. HCM', note: 'Mua ngói và gạch sân vườn' },
        { code: 'KH0008', name: 'Chị Trang - Khách Lẻ Quận 9', phone: '0918 777 888', address: '340 Lê Văn Việt, Thủ Đức', note: 'Mua lẻ sửa nhà' },
        { code: 'KH0009', name: 'Anh Hải - Thầu Hoàn Thiện Bình Thạnh', phone: '0944 888 999', address: '90 Xô Viết Nghệ Tĩnh, Bình Thạnh', note: 'Chuyên keo dán gạch và nẹp inox' },
        { code: 'KH0010', name: 'Anh Phong - Khách Cũ (Tạm ngưng)', phone: '0902 999 000', address: 'Bình Dương', note: 'Ngưng hoạt động' }
      ];

  const customers = customerSpecs.map((spec) => store.createCustomer(spec));
  // Deactivate the last customer to test inactive customer UI
  store.deactivateCustomer(customers[customers.length - 1].id);

  // =========================================================================
  // 7. PURCHASE ORDERS (Completed + Draft) -> Seeds realistic stock & cost!
  // =========================================================================
  const purchaseScenarios = [
    {
      daysAgo: 28,
      hour: 8,
      supplier: suppliers[0], // Gạch Thăng Long
      paymentMethod: 'bank',
      paidRatio: 0.7, // Partial payment -> creates supplier debt
      items: [
        buildLine(products[0], 220, 215000, 'Lô gạch 80x80 loại 1'),
        buildLine(products[1], 300, 138000, 'Gạch ốp 40x80 trắng'),
        buildLine(products[2], 250, 148000, 'Gạch 60x60 đá mờ'),
        buildLine(products[3], 160, 162000, 'Gạch giả gỗ'),
        buildLine(products[4], 180, 112000, 'Gạch sân vườn'),
        buildLine(products[5], 90, 195000, 'Gạch thẻ trang trí')
      ],
      complete: true
    },
    {
      daysAgo: 25,
      hour: 9,
      supplier: suppliers[2], // TBVS Hoàng Gia
      paymentMethod: 'bank',
      paidRatio: 0.65,
      items: [
        buildLine(products[6], 25, 2450000, 'Bồn cầu Viglacera'),
        buildLine(products[7], 35, 680000, 'Chậu + chân lavabo'),
        buildLine(products[8], 80, 175000, 'Vòi lavabo lạnh'),
        buildLine(products[9], 30, 1180000, 'Sen cây inox 304'),
        buildLine(products[10], 28, 1050000, 'Chậu rửa chén 2 hộc'),
        buildLine(products[11], 24, 520000, 'Gương LED 60x80')
      ],
      complete: true
    },
    {
      daysAgo: 22,
      hour: 10,
      supplier: suppliers[1], // Sơn Hà
      paymentMethod: 'bank',
      paidRatio: 0.5,
      items: [
        buildLine(products[12], 18, 2050000, 'Bồn nhựa 1000L đứng'),
        buildLine(products[13], 12, 4350000, 'Bồn inox 1500L ngang'),
        buildLine(products[14], 8, 5600000, 'Máy NLMT 180L')
      ],
      complete: true
    },
    {
      daysAgo: 19,
      hour: 14,
      supplier: suppliers[3], // Ngói Nippon
      paymentMethod: 'bank',
      paidRatio: 1.0, // Paid in full
      items: [
        buildLine(products[15], 3500, 16000, 'Ngói màu NC-04'),
        buildLine(products[16], 400, 28000, 'Ngói nóc')
      ],
      complete: true
    },
    {
      daysAgo: 16,
      hour: 11,
      supplier: suppliers[4], // Ống nước Minh Hùng
      paymentMethod: 'cash',
      paidRatio: 0.8,
      items: [
        buildLine(products[17], 180, 142000, 'Ống PVC Phi 90'),
        buildLine(products[18], 320, 29000, 'Ống PVC Phi 27'),
        buildLine(products[19], 500, 7500, 'Co 90 Phi 60'),
        buildLine(products[20], 300, 12000, 'Tê cầu 90/60'),
        buildLine(products[21], 140, 62000, 'Van đồng Phi 27')
      ],
      complete: true
    },
    {
      daysAgo: 12,
      hour: 15,
      supplier: suppliers[5], // Điện máy Panasonic
      paymentMethod: 'cash',
      paidRatio: 0.4,
      items: [
        buildLine(products[22], 25, 950000, 'Quạt trần 3 cánh'),
        buildLine(products[23], 200, 48000, 'Đèn LED 9W 3 màu')
      ],
      complete: true
    },
    {
      daysAgo: 8,
      hour: 9,
      supplier: suppliers[6], // Weber
      paymentMethod: 'bank',
      paidRatio: 1.0,
      items: [
        buildLine(products[24], 240, 132000, 'Keo dán gạch 25kg'),
        // Deliberately small stock for SP0026 (nẹp V inox) so later sales trigger negative stock alert!
        buildLine(products[25], 15, 82000, 'Nẹp V Inox 1.5P - đợt 1')
      ],
      complete: true
    },
    {
      daysAgo: 1,
      hour: 16,
      supplier: suppliers[0], // Draft purchase order
      paymentMethod: 'bank',
      paidRatio: 0,
      items: [
        buildLine(products[0], 100, 215000, 'Dự kiến nhập bổ sung cuối tháng'),
        buildLine(products[1], 150, 138000, '')
      ],
      complete: false
    },
    {
      daysAgo: 0,
      hour: 8,
      supplier: suppliers[4], // Second draft purchase order
      paymentMethod: 'cash',
      paidRatio: 0,
      items: [
        buildLine(products[19], 250, 7500, 'Chờ xác nhận giá mới'),
        buildLine(products[21], 60, 62000, '')
      ],
      complete: false
    }
  ];

  const completedPurchases = [];
  for (const sc of purchaseScenarios) {
    const total = sc.items.reduce((s, it) => s + it.total, 0);
    const paidAmount = Math.round((total * sc.paidRatio) / 10000) * 10000;
    const iso = daysAgoIso(sc.daysAgo, sc.hour, 15);
    const doc = runAtDate(store, iso, () => {
      const draft = store.createPurchaseDocument({
        supplierId: sc.supplier.id,
        paymentMethod: sc.paymentMethod,
        paidAmount,
        items: sc.items
      });
      return sc.complete ? store.completePurchaseDocument(draft.id) : draft;
    });
    if (sc.complete) completedPurchases.push(doc);
  }

  // =========================================================================
  // 8. PURCHASE RETURNS (3 completed + 1 draft)
  // =========================================================================
  runAtDate(store, daysAgoIso(20, 15, 0), () => {
    const pr = store.createPurchaseReturn({
      purchaseDocumentId: completedPurchases[0].id,
      paymentMethod: 'cash',
      note: 'Trả 12m gạch 80x80 bị sứt góc khi vận chuyển'
    });
    store.updatePurchaseReturn(pr.id, {
      items: [{ ...completedPurchases[0].items[0], quantity: 12, total: 12 * 215000 }]
    });
    return store.completePurchaseReturn(pr.id);
  });

  runAtDate(store, daysAgoIso(15, 11, 30), () => {
    const pr = store.createPurchaseReturn({
      purchaseDocumentId: completedPurchases[1].id,
      paymentMethod: 'bank',
      note: 'Trả 2 chậu rửa chén bị móp viền inox, trừ công nợ NCC'
    });
    store.updatePurchaseReturn(pr.id, {
      items: [{ ...completedPurchases[1].items[4], quantity: 2, total: 2 * 1050000 }]
    });
    return store.completePurchaseReturn(pr.id);
  });

  runAtDate(store, daysAgoIso(10, 14, 0), () => {
    const pr = store.createPurchaseReturn({
      purchaseDocumentId: completedPurchases[3].id,
      paymentMethod: 'cash',
      note: 'Hoàn trả 80 viên ngói nứt rạn khi hạ hàng'
    });
    store.updatePurchaseReturn(pr.id, {
      items: [{ ...completedPurchases[3].items[0], quantity: 80, total: 80 * 16000 }]
    });
    return store.completePurchaseReturn(pr.id);
  });

  runAtDate(store, daysAgoIso(1, 10, 0), () => {
    const pr = store.createPurchaseReturn({
      purchaseDocumentId: completedPurchases[5].id,
      paymentMethod: 'cash',
      note: 'Phiếu nháp trả 2 quạt trần lỗi hộp số chờ đại lý xác nhận'
    });
    return store.updatePurchaseReturn(pr.id, {
      items: [{ ...completedPurchases[5].items[0], quantity: 2, total: 2 * 950000 }]
    });
  });

  // Supplier debt payments (2 payments)
  runAtDate(store, daysAgoIso(14, 16, 0), () =>
    store.createSupplierPayment({
      supplierId: suppliers[0].id,
      amount: 15000000,
      paymentMethod: 'bank',
      note: 'Chuyển khoản thanh toán bớt công nợ gạch đợt 1'
    })
  );
  runAtDate(store, daysAgoIso(7, 10, 30), () =>
    store.createSupplierPayment({
      supplierId: suppliers[1].id,
      amount: 20000000,
      paymentMethod: 'bank',
      note: 'Thanh toán công nợ Sơn Hà đợt 1'
    })
  );

  // =========================================================================
  // 9. SALES INVOICES (20 diverse invoices across last 25 days)
  //    Covers: cash, bank, full paid, partial debt, unpaid credit, overpayment,
  //    % discount, VND discount, fee, guest/Khách lẻ, decimal qty, negative stock,
  //    revised invoice, cancelled invoice, and 3 draft tabs!
  // =========================================================================
  const createAndCompleteSale = ({
    daysAgo,
    hour = 10,
    minute = 0,
    customerId = 'guest-new',
    items,
    discount = 0,
    discountType = 'vnd',
    fee = 0,
    paymentMethod = 'cash',
    paidAmount = null, // null = pay exact net total
    note = ''
  }) => {
    const iso = daysAgoIso(daysAgo, hour, minute);
    return runAtDate(store, iso, () => {
      const draft = store.createDocument({ kind: 'sales', customerId });
      const subtotal = items.reduce((sum, it) => sum + Math.round(it.quantity * it.price), 0);
      const discountValue = discountType === 'percent' ? Math.round((subtotal * discount) / 100) : discount;
      const netTotal = Math.max(0, subtotal - discountValue + fee);
      const finalPaid = paidAmount === null ? netTotal : paidAmount;

      store.updateDocument(draft.id, {
        customerId,
        items,
        discount,
        discountType,
        fee,
        paymentMethod,
        paidAmount: finalPaid,
        invoiceDate: dateOnlyFromIso(iso),
        note
      });
      return store.completeDocument(draft.id);
    });
  };

  const completedSales = [];

  // Sale 1: Full paid cash - Contractor Anh Hùng (21 days ago)
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 21,
      hour: 9,
      customerId: customers[0].id,
      items: [
        buildLine(products[0], 45, null, 'Giao tầng trệt'),
        buildLine(products[1], 60),
        buildLine(products[24], 30)
      ],
      discount: 2,
      discountType: 'percent',
      fee: 250000,
      paymentMethod: 'cash',
      paidAmount: 20000000, // Partial -> creates debt
      note: 'Giao đợt 1 công trình Bình Hưng, hẹn cuối tháng thanh toán phần còn lại'
    })
  );

  // Sale 2: Full paid bank - Chị Lan (19 days ago)
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 19,
      hour: 11,
      customerId: customers[1].id,
      items: [
        buildLine(products[6], 4),
        buildLine(products[7], 6),
        buildLine(products[8], 10),
        buildLine(products[11], 4)
      ],
      discount: 500000,
      discountType: 'vnd',
      paymentMethod: 'bank',
      paidAmount: null,
      note: 'Đã nhận chuyển khoản Vietcombank'
    })
  );

  // Sale 3: Unpaid credit (ghi nợ toàn bộ) - Công ty XD An Khang Phát (17 days ago)
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 17,
      hour: 14,
      customerId: customers[2].id,
      items: [
        buildLine(products[12], 4),
        buildLine(products[13], 2),
        buildLine(products[14], 2)
      ],
      paymentMethod: 'bank',
      paidAmount: 0,
      note: 'Công nợ công trình 15 ngày, xuất hóa đơn VAT'
    })
  );

  // Sale 4: Dealer bulk order with partial payment - Anh Minh (15 days ago)
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 15,
      hour: 8,
      customerId: customers[3].id,
      items: [
        buildLine(products[15], 1200),
        buildLine(products[16], 120),
        buildLine(products[17], 40),
        buildLine(products[19], 120)
      ],
      discount: 3,
      discountType: 'percent',
      paymentMethod: 'bank',
      paidAmount: 25000000,
      note: 'Chành xe Long An nhận hàng lúc 10h'
    })
  );

  // Sale 5: Walk-in Khách lẻ cash (14 days ago)
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 14,
      hour: 15,
      customerId: 'guest-new',
      items: [
        buildLine(products[9], 2),
        buildLine(products[23], 12),
        buildLine(products[21], 4)
      ],
      paymentMethod: 'cash',
      paidAmount: null,
      note: 'Khách mua trực tiếp tại cửa hàng'
    })
  );

  // Sale 6: Overpayment (tạo tiền dư / credit âm debt) - Anh Khánh (13 days ago)
  const overpayCustomer = customers[Math.min(12, customers.length - 2)];
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 13,
      hour: 10,
      customerId: overpayCustomer.id,
      items: [
        buildLine(products[2], 25.5, null, 'Số lượng lẻ theo m²'),
        buildLine(products[24], 15)
      ],
      paymentMethod: 'bank',
      paidAmount: 12000000, // Higher than invoice total (~7.37M) -> creates ~4.63M credit balance!
      note: 'Khách chuyển dư làm tiền cọc cho các đợt lấy hàng sau'
    })
  );

  // Sale 7: Decimal quantities + partial debt - Chú Bảy (11 days ago)
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 11,
      hour: 9,
      customerId: customers[4].id,
      items: [
        buildLine(products[0], 32.4, null, 'Đo thực tế phòng khách'),
        buildLine(products[3], 28.8, null, 'Phòng ngủ tầng 2'),
        buildLine(products[24], 25)
      ],
      fee: 150000,
      paymentMethod: 'cash',
      paidAmount: 15000000,
      note: 'Giao xe ba gác vào hẻm'
    })
  );

  // Sale 8: Paid in full - Chị Thảo (9 days ago)
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 9,
      hour: 16,
      customerId: customers[5].id,
      items: [
        buildLine(products[10], 1),
        buildLine(products[8], 2),
        buildLine(products[22], 2)
      ],
      discount: 100000,
      discountType: 'vnd',
      paymentMethod: 'cash',
      paidAmount: null,
      note: 'Khách tự chở về'
    })
  );

  // Sale 9: Electrician order - Anh Dũng (7 days ago)
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 7,
      hour: 8,
      customerId: customers[6].id,
      items: [
        buildLine(products[17], 35),
        buildLine(products[18], 80),
        buildLine(products[19], 100),
        buildLine(products[20], 60),
        buildLine(products[21], 30),
        buildLine(products[23], 40)
      ],
      paymentMethod: 'cash',
      paidAmount: 10000000,
      note: 'Ghi nợ phần còn lại, đối chiếu cuối tuần'
    })
  );

  // Sale 10: Will be REVISED via revisePosDocument to test revision lineage! (6 days ago)
  const saleToRevise = createAndCompleteSale({
    daysAgo: 6,
    hour: 11,
    customerId: customers[7].id,
    items: [
      buildLine(products[6], 3),
      buildLine(products[9], 3),
      buildLine(products[11], 3)
    ],
    paymentMethod: 'bank',
    paidAmount: 12000000,
    note: 'Đơn gốc trước khi điều chỉnh số lượng'
  });
  runAtDate(store, daysAgoIso(5, 14, 20), () =>
    store.revisePosDocument(saleToRevise.id, {
      items: [
        buildLine(products[6], 4, null, 'Khách bổ sung thêm 1 bộ'),
        buildLine(products[9], 3),
        buildLine(products[11], 3)
      ],
      paidAmount: 15000000,
      paymentMethod: 'bank',
      note: 'Đã sửa hóa đơn: tăng từ 3 lên 4 bồn cầu và thu thêm 3.000.000₫'
    })
  );
  completedSales.push(saleToRevise);

  // Sale 11: Will be CANCELLED via cancelDocument to test cancelled invoice & reversals! (5 days ago)
  const saleToCancel = createAndCompleteSale({
    daysAgo: 5,
    hour: 10,
    customerId: customers[8].id,
    items: [
      buildLine(products[4], 40),
      buildLine(products[5], 15)
    ],
    paymentMethod: 'cash',
    paidAmount: 5000000,
    note: 'Khách đổi mẫu gạch khác -> hủy đơn'
  });
  runAtDate(store, daysAgoIso(5, 11, 10), () =>
    store.cancelDocument(saleToCancel.id, { reason: 'Khách đổi mẫu gạch, lập lại hóa đơn mới' })
  );

  // Sale 12: Triggers NEGATIVE STOCK on SP0026 (only 15 purchased, selling 22!) (4 days ago)
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 4,
      hour: 13,
      customerId: customers[0].id,
      items: [
        buildLine(products[25], 22, null, 'Giao trước, nhập bù kho sau'),
        buildLine(products[2], 50)
      ],
      paymentMethod: 'cash',
      paidAmount: 8000000,
      note: 'Đơn gấp công trình - cho phép xuất âm kho nẹp V inox'
    })
  );

  // Sale 13: Yesterday morning - bank paid in full
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 1,
      hour: 9,
      minute: 30,
      customerId: customers[Math.min(9, customers.length - 2)].id,
      items: [
        buildLine(products[4], 55),
        buildLine(products[23], 24),
        buildLine(products[24], 20)
      ],
      discount: 5,
      discountType: 'percent',
      paymentMethod: 'bank',
      paidAmount: null,
      note: 'Giao sân vườn quán cà phê'
    })
  );

  // Sale 14: Yesterday afternoon - partial payment
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 1,
      hour: 15,
      minute: 15,
      customerId: customers[Math.min(10, customers.length - 2)].id,
      items: [
        buildLine(products[15], 900),
        buildLine(products[16], 90)
      ],
      fee: 300000,
      paymentMethod: 'cash',
      paidAmount: 15000000,
      note: 'Xe tải giao tận công trình Củ Chi'
    })
  );

  // Sale 15: Today morning - Walk-in Khách lẻ cash
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 0,
      hour: 8,
      minute: 20,
      customerId: 'guest-new',
      items: [
        buildLine(products[8], 3),
        buildLine(products[18], 10),
        buildLine(products[20], 15)
      ],
      paymentMethod: 'cash',
      paidAmount: null,
      note: 'Khách lẻ sáng nay'
    })
  );

  // Sale 16: Today mid-morning - Regular customer paid via bank
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 0,
      hour: 10,
      minute: 5,
      customerId: customers[1].id,
      items: [
        buildLine(products[0], 30),
        buildLine(products[10], 2),
        buildLine(products[24], 18)
      ],
      discount: 200000,
      discountType: 'vnd',
      paymentMethod: 'bank',
      paidAmount: null,
      note: 'Giao hàng nhanh trong sáng nay'
    })
  );

  // Sale 17: Today - Contractor partial debt
  completedSales.push(
    createAndCompleteSale({
      daysAgo: 0,
      hour: 11,
      minute: 40,
      customerId: customers[0].id,
      items: [
        buildLine(products[6], 2),
        buildLine(products[7], 3),
        buildLine(products[22], 4)
      ],
      paymentMethod: 'cash',
      paidAmount: 5000000,
      note: 'Ghi nợ phần còn lại vào sổ công nợ tháng 11'
    })
  );

  // =========================================================================
  // 10. SALES RETURNS (4 completed + 1 draft)
  // =========================================================================
  // Return 1: Linked to Sale 2 (Chị Lan) - cash refund
  runAtDate(store, daysAgoIso(18, 10, 0), () => {
    const ret = store.createDocument({ kind: 'return', referenceDocumentId: completedSales[1].id });
    const srcItem = completedSales[1].items[2]; // Vòi lavabo (qty 10)
    store.updateDocument(ret.id, {
      items: [{ ...srcItem, quantity: 2, total: 2 * srcItem.price }],
      paymentMethod: 'cash',
      paidAmount: 2 * srcItem.price,
      note: 'Khách dư 2 vòi lavabo nguyên hộp, hoàn tiền mặt'
    });
    return store.completeDocument(ret.id);
  });

  // Return 2: Linked to Sale 1 (Anh Hùng - has debt) - offset against debt (paidAmount = 0)
  runAtDate(store, daysAgoIso(16, 15, 30), () => {
    const ret = store.createDocument({ kind: 'return', referenceDocumentId: completedSales[0].id });
    const srcItem = completedSales[0].items[1]; // Gạch 40x80 (qty 60)
    store.updateDocument(ret.id, {
      items: [{ ...srcItem, quantity: 8, total: 8 * srcItem.price }],
      paymentMethod: 'cash',
      paidAmount: 0,
      note: 'Trả 8m gạch dư công trình -> cấn trừ trực tiếp vào công nợ'
    });
    return store.completeDocument(ret.id);
  });

  // Return 3: Linked to Sale 4 (Anh Minh) - bank refund
  runAtDate(store, daysAgoIso(12, 11, 0), () => {
    const ret = store.createDocument({ kind: 'return', referenceDocumentId: completedSales[3].id });
    const srcItem = completedSales[3].items[2]; // Ống PVC Phi 90 (qty 40)
    store.updateDocument(ret.id, {
      items: [{ ...srcItem, quantity: 5, total: 5 * srcItem.price }],
      paymentMethod: 'bank',
      paidAmount: 5 * srcItem.price,
      note: 'Trả 5 cây ống dư, hoàn tiền chuyển khoản'
    });
    return store.completeDocument(ret.id);
  });

  // Return 4: Standalone walk-in return (no linked invoice)
  runAtDate(store, daysAgoIso(2, 16, 0), () => {
    const ret = store.createDocument({ kind: 'return', customerId: 'guest-new' });
    store.updateDocument(ret.id, {
      items: [buildLine(products[23], 4, null, 'Đèn LED đổi trả nguyên tem')],
      paymentMethod: 'cash',
      paidAmount: 4 * products[23].basePrice,
      note: 'Khách lẻ trả nhanh 4 bóng đèn LED mua thừa'
    });
    return store.completeDocument(ret.id);
  });

  // =========================================================================
  // 11. DRAFT POS TABS (2 sales drafts + 1 return draft for immediate POS testing)
  // =========================================================================
  runAtDate(store, daysAgoIso(0, 12, 10), () => {
    const d1 = store.createDocument({ kind: 'sales', customerId: customers[4].id });
    return store.updateDocument(d1.id, {
      items: [
        buildLine(products[1], 40, null, 'Chờ khách chốt màu ron'),
        buildLine(products[24], 12)
      ],
      note: 'Đơn nháp đang báo giá cho Chú Bảy'
    });
  });

  runAtDate(store, daysAgoIso(0, 12, 20), () => {
    const d2 = store.createDocument({ kind: 'sales', customerId: 'guest-new' });
    return store.updateDocument(d2.id, {
      items: [buildLine(products[9], 1), buildLine(products[22], 1)],
      note: 'Đơn nháp khách lẻ tại quầy'
    });
  });

  runAtDate(store, daysAgoIso(0, 12, 25), () => {
    const rDraft = store.createDocument({ kind: 'return', referenceDocumentId: completedSales[7].id });
    const srcItem = completedSales[7].items[2]; // Quạt trần
    return store.updateDocument(rDraft.id, {
      items: [{ ...srcItem, quantity: 1, total: srcItem.price }],
      note: 'Nháp trả hàng chờ kiểm tra hộp sản phẩm'
    });
  });

  // =========================================================================
  // 12. CUSTOMER DEBT PAYMENTS (3 active + 1 cancelled to test audit trail)
  // =========================================================================
  runAtDate(store, daysAgoIso(10, 10, 0), () =>
    store.createCustomerPayment({
      customerId: customers[0].id,
      amount: 5000000,
      paymentMethod: 'cash',
      note: 'Anh Hùng trả bớt công nợ tiền mặt'
    })
  );

  runAtDate(store, daysAgoIso(6, 15, 0), () =>
    store.createCustomerPayment({
      customerId: customers[2].id,
      amount: 18000000,
      paymentMethod: 'bank',
      note: 'Công ty An Khang Phát chuyển khoản đợt 1'
    })
  );

  const paymentToCancel = runAtDate(store, daysAgoIso(4, 16, 30), () =>
    store.createCustomerPayment({
      customerId: customers[3].id,
      amount: 3000000,
      paymentMethod: 'cash',
      note: 'Thu nhầm số tiền -> sẽ hủy để lập lại'
    })
  );
  if (paymentToCancel?.entry?.id) {
    runAtDate(store, daysAgoIso(4, 16, 45), () =>
      store.cancelCustomerPayment(customers[3].id, paymentToCancel.entry.id, {
        reason: 'Nhập nhầm số tiền thu nợ, đã hủy và lập phiếu mới'
      })
    );
  }

  runAtDate(store, daysAgoIso(3, 9, 30), () =>
    store.createCustomerPayment({
      customerId: customers[3].id,
      amount: 5000000,
      paymentMethod: 'bank',
      note: 'Anh Minh chuyển khoản trả nợ đúng số tiền'
    })
  );

  // =========================================================================
  // 13. BUSINESS ORDERS (4 orders: 2 open with deposit, 1 completed, 1 cancelled)
  // =========================================================================
  runAtDate(store, daysAgoIso(8, 10, 0), () =>
    store.createBusinessOrder({
      customerId: customers[4].id,
      items: [
        buildLine(products[0], 60),
        buildLine(products[6], 3)
      ],
      paidAmount: 5000000,
      paymentMethod: 'bank',
      deliveryDate: dateOnlyFromIso(daysAgoIso(-3, 9, 0)),
      note: 'Đặt trước cho giai đoạn hoàn thiện tầng 3, đã cọc 5 triệu'
    })
  );

  runAtDate(store, daysAgoIso(3, 14, 0), () =>
    store.createBusinessOrder({
      customerId: customers[7].id,
      items: [
        buildLine(products[13], 2),
        buildLine(products[14], 2)
      ],
      paidAmount: 4000000,
      paymentMethod: 'cash',
      deliveryDate: dateOnlyFromIso(daysAgoIso(-5, 9, 0)),
      note: 'Đặt hàng bồn inox + NLMT giao tuần sau'
    })
  );

  const boCompleted = runAtDate(store, daysAgoIso(12, 9, 0), () =>
    store.createBusinessOrder({
      customerId: customers[1].id,
      items: [buildLine(products[11], 5)],
      paidAmount: 1000000,
      paymentMethod: 'cash',
      deliveryDate: dateOnlyFromIso(daysAgoIso(9, 9, 0)),
      note: 'Đơn đặt gương LED đã giao xong'
    })
  );
  runAtDate(store, daysAgoIso(9, 10, 0), () => store.completeBusinessOrder(boCompleted.id));

  const boCancelled = runAtDate(store, daysAgoIso(10, 14, 0), () =>
    store.createBusinessOrder({
      customerId: customers[5].id,
      items: [buildLine(products[22], 3)],
      paidAmount: 500000,
      paymentMethod: 'cash',
      deliveryDate: dateOnlyFromIso(daysAgoIso(6, 9, 0)),
      note: 'Khách đổi ý hủy đơn đặt quạt trần'
    })
  );
  runAtDate(store, daysAgoIso(7, 11, 0), () => store.cancelBusinessOrder(boCancelled.id));

  // =========================================================================
  // 14. MANUAL CASHBOOK ENTRIES (Receipts & Payments for operating expenses)
  // =========================================================================
  const manualCashbook = [
    { daysAgo: 20, type: 'payment', category: 'Chi phí vận chuyển', amount: 1850000, paymentMethod: 'cash', partyName: 'Đội xe ba gác giao hàng', note: 'Tiền xăng và công chở gạch tuần 1' },
    { daysAgo: 15, type: 'payment', category: 'Chi phí điện nước', amount: 2450000, paymentMethod: 'bank', partyName: 'Điện lực TP. HCM', note: 'Thanh toán tiền điện kho và showroom tháng 10' },
    { daysAgo: 10, type: 'receipt', category: 'Thu nhập khác', amount: 3500000, paymentMethod: 'bank', partyName: 'Gạch Thăng Long', note: 'Chiết khấu thưởng doanh số quý 3' },
    { daysAgo: 5, type: 'payment', category: 'Lương & Thưởng', amount: 8500000, paymentMethod: 'bank', partyName: 'Nhân viên cửa hàng', note: 'Tạm ứng lương giữa tháng 11' },
    { daysAgo: 2, type: 'payment', category: 'Chi phí bốc xếp', amount: 650000, paymentMethod: 'cash', partyName: 'Tổ bốc xếp kho', note: 'Bốc dỡ container gạch mới về' },
    { daysAgo: 0, type: 'receipt', category: 'Thu nhập khác', amount: 1200000, paymentMethod: 'cash', partyName: 'Thu hồi pallet gỗ', note: 'Bán thanh lý pallet gỗ thừa tại kho' }
  ];
  for (const entry of manualCashbook) {
    runAtDate(store, daysAgoIso(entry.daysAgo, 16, 30), () => store.createCashbookEntry(entry));
  }

  // =========================================================================
  // 15. INVENTORY CHECKS (2 completed + 1 draft)
  // =========================================================================
  runAtDate(store, daysAgoIso(14, 17, 30), () => {
    const snap0 = store.getInventorySnapshot(products[0].id, 'KHO_CHUNG');
    const snap1 = store.getInventorySnapshot(products[19].id, 'KHO_CHUNG');
    const chk = store.createInventoryCheck({
      warehouseCode: 'KHO_CHUNG',
      note: 'Kiểm kho định kỳ giữa tháng 11 - khu gạch và ống nhựa',
      items: [
        { productId: products[0].id, countedQuantity: Math.max(0, (snap0?.stockOnHand ?? 0) - 2), note: 'Vỡ 2m trong kho' },
        { productId: products[19].id, countedQuantity: (snap1?.stockOnHand ?? 0) + 5, note: 'Dư 5 cái khi kiểm đếm lại' }
      ]
    });
    return store.completeInventoryCheck(chk.id);
  });

  runAtDate(store, daysAgoIso(6, 17, 0), () => {
    const snap2 = store.getInventorySnapshot(products[24].id, 'KHO_CHUNG');
    const chk = store.createInventoryCheck({
      warehouseCode: 'KHO_CHUNG',
      note: 'Kiểm kho đột xuất keo dán gạch Weber',
      items: [
        { productId: products[24].id, countedQuantity: Math.max(0, (snap2?.stockOnHand ?? 0) - 1), note: '1 bao bị ẩm rách' }
      ]
    });
    return store.completeInventoryCheck(chk.id);
  });

  // Draft inventory check
  runAtDate(store, daysAgoIso(0, 11, 0), () => {
    const snap3 = store.getInventorySnapshot(products[6].id, 'KHO_CHUNG');
    return store.createInventoryCheck({
      warehouseCode: 'KHO_CHUNG',
      note: 'Phiếu kiểm kho nháp cuối tháng 11 (đang đếm)',
      items: [
        { productId: products[6].id, countedQuantity: snap3?.stockOnHand ?? 0, note: 'Khớp số lượng' }
      ]
    });
  });

  // =========================================================================
  // 16. NOTIFICATIONS (Urgent, Important, Normal)
  // =========================================================================
  store.addNotification({
    title: 'Cảnh báo tồn kho âm: Nẹp V Inox 304 1.5P',
    content: 'Sản phẩm SP0026 hiện đang tồn kho âm (-7 cây). Vui lòng nhập bổ sung từ NCC Weber Sài Gòn.',
    priority: 'urgent',
    target_store: code,
    sender_name: 'Hệ thống Kho vận',
    created_at: daysAgoIso(0, 8, 30)
  });

  store.addNotification({
    title: 'Nhắc đối chiếu công nợ khách hàng cuối tháng',
    content: 'Vui lòng gửi bảng đối chiếu công nợ cho Anh Hùng, Công ty An Khang Phát và Anh Minh trước ngày 30/11.',
    priority: 'important',
    target_store: code,
    sender_name: 'Quản trị viên',
    created_at: daysAgoIso(1, 9, 0)
  });

  store.addNotification({
    title: 'Cập nhật bảng giá gạch Thăng Long từ T12/2026',
    content: 'NCC Gạch Men Thăng Long thông báo điều chỉnh nhẹ giá dòng 80x80 từ 01/12/2026.',
    priority: 'normal',
    target_store: 'all',
    sender_name: 'Quản trị viên',
    created_at: daysAgoIso(3, 14, 0)
  });

  // =========================================================================
  // 17. PERSIST CLEANLY TO LOCAL SQLITE
  // =========================================================================
  // Remove WAL/SHM sidecars if stale before clean write
  for (const suffix of ['', '-wal', '-shm']) {
    const p = `${dbPath}${suffix}`;
    if (existsSync(p)) {
      try {
        unlinkSync(p);
      } catch {
        // Ignore if locked; saveRuntimeSnapshot will overwrite in place
      }
    }
  }

  const snapshot = store.toRuntimeSnapshot();
  saveRuntimeSnapshot(dbPath, snapshot);

  const negStock = store.getNegativeInventorySnapshots();
  console.log(`✅ Seeded ${code} successfully!`);
  console.log(`   - Products:          ${snapshot.products.length} (Negative stock items: ${negStock.length})`);
  console.log(`   - Customers:         ${snapshot.customers.length}`);
  console.log(`   - Suppliers:         ${snapshot.suppliers.length}`);
  console.log(`   - Staff:             ${snapshot.staff.length}`);
  console.log(`   - Sales/Return docs: ${snapshot.documents.length}`);
  console.log(`   - Purchase docs:     ${snapshot.purchaseDocuments.length}`);
  console.log(`   - Purchase returns:  ${snapshot.purchaseReturnOrders.length}`);
  console.log(`   - Business orders:   ${snapshot.businessOrders.length}`);
  console.log(`   - Debt entries:      ${snapshot.customerDebtEntries.length} (customer) / ${snapshot.supplierDebtEntries.length} (supplier)`);
  console.log(`   - Cashbook entries:  ${snapshot.cashbookEntries.length}`);
  console.log(`   - Inventory checks:  ${snapshot.inventoryChecks.length}`);
  console.log(`   - Inv movements:     ${snapshot.inventoryMovements.length}`);
  console.log(`   - Notifications:     ${snapshot.notifications.length}`);
}

console.log('================================================================');
console.log('LOCAL-ONLY MODE: Seeding .runtime-data/tenants/CS01.sqlite & CS02.sqlite');
console.log('Local SQLite demo databases seeded successfully.');
console.log('================================================================');

seedTenant('CS01');
seedTenant('CS02');

console.log('\n🎉 All local mock databases created successfully!');
