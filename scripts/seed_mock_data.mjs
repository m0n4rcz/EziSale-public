(async () => {
  console.log('--- Bắt đầu tạo Mock Data cho NCC, Đơn nhập hàng và Trả hàng nhập ---');

  // 1. Đăng nhập lấy Auth token
  const loginRes = await fetch('http://localhost:3002/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin_cs01', pin: '6868' })
  });
  if (!loginRes.ok) {
    throw new Error('Đăng nhập thất bại: ' + (await loginRes.text()));
  }
  const { token } = await loginRes.json();
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };
  console.log('1. Đăng nhập thành công, đã nhận Auth token.');

  // 2. Lấy danh sách sản phẩm thực tế để liên kết mã và ID chính xác
  const productsRes = await fetch('http://localhost:3002/api/pos/products', { headers });
  const productsData = await productsRes.json();
  const products = productsData.items || [];
  console.log(`2. Đã tải ${products.length} sản phẩm thực tế từ hệ thống.`);

  const findProduct = (codePrefix, nameKeyword) => {
    return products.find(p => 
      (codePrefix && p.code.includes(codePrefix)) || 
      (nameKeyword && p.name.toLowerCase().includes(nameKeyword.toLowerCase()))
    ) || products[0];
  };

  const pGach4080 = findProduct('', '4080 TRẮNG TL') || products[0];
  const pGach8080 = findProduct('', '8080 TRẮNG TL') || products[1];
  const pBonNuoc = findProduct('', 'BỒN NHỰA SH 1000L') || products[2];
  const pMangRua = findProduct('', 'MANG RƯA CHEN') || products[3];
  const pVInox = findProduct('', 'V INOX 1.5P') || products[4];
  const pChauChan = findProduct('', 'CHẬU + CHÂN') || products[5];
  const pVoiLanh = findProduct('', 'VOI LA BÔ LANH') || products[6];
  const pNgoiNippon = findProduct('', 'NGÓI NC-NIPPON') || products[7];
  const pQuatTran = findProduct('', 'QUẠT TRẦN') || products[8];
  const pCo8P = findProduct('', 'CO 8P') || products[9];
  const pTCau = findProduct('', 'T CẦU') || products[10];

  // 3. Danh sách 8 Nhà cung cấp chuẩn
  const suppliersToCreate = [
    {
      code: 'NCC001',
      name: 'Công ty TNHH Gạch Men & Gốm Sứ Thăng Long',
      phone: '028 3876 5432',
      email: 'thanglong.ceramics@griston.vn',
      address: 'Lô B2, KCN Vĩnh Lộc, Bình Chánh, TP. Hồ Chí Minh',
      note: 'Chuyên cung cấp gạch ốp lát 40x80, 60x60, 80x80 và gốm sứ CERAMICS GRISTON',
      companyName: 'Công ty TNHH Gạch Men & Gốm Sứ Thăng Long',
      taxCode: '0305678912',
      active: true,
      debt: 15500000
    },
    {
      code: 'NCC002',
      name: 'Công ty Cổ Phần Nhựa Quốc Tế Sơn Hà',
      phone: '028 3754 8888',
      email: 'kinhdoanh@sonha.com.vn',
      address: 'Số 292 Kinh Dương Vương, P. An Lạc, Q. Bình Tân, TP. HCM',
      companyName: 'Công ty Cổ Phần Quốc Tế Sơn Hà - CN Miền Nam',
      taxCode: '0101567890',
      note: 'Bồn nước inox, bồn nhựa SH 1000L, 2000L, máy nước nóng năng lượng mặt trời',
      active: true,
      debt: 24000000
    },
    {
      code: 'NCC003',
      name: 'Tổng Kho Thiết Bị Vệ Sinh & Sen Vòi Inox Hoàng Gia',
      phone: '0903 889 776',
      email: 'vattunha.hoanggia@gmail.com',
      address: '158/4 Tô Hiến Thành, Phường 15, Quận 10, TP. Hồ Chí Minh',
      companyName: 'Công ty TNHH Thương Mại Xây Dựng Hoàng Gia Phát',
      taxCode: '0312456781',
      note: 'V inox 1.5P, chậu rửa chén, vòi lavabo lạnh, sen tắm, móc áo inox 304',
      active: true,
      debt: 8200000
    },
    {
      code: 'NCC004',
      name: 'Nhà Máy Ngói Màu Nippon Gold & Đồng Tâm',
      phone: '0274 382 1234',
      email: 'contact@nippon-roof.vn',
      address: 'Đường số 3, KCN Sóng Thần 1, Dĩ An, Bình Dương',
      companyName: 'Công ty Cổ Phần Sản Xuất Vật Liệu Mái Nippon Gold',
      taxCode: '3701234567',
      note: 'Ngói màu Nippon NC, ngói nóc, ngói rìa, phụ kiện ngói chống thấm',
      active: true,
      debt: 0
    },
    {
      code: 'NCC005',
      name: 'Công ty TNHH Ống Nước & Phụ Kiện Nhựa Minh Hùng',
      phone: '028 3960 1122',
      email: 'sales@minhhungplastic.com',
      address: 'Lô C5-6 Cụm Công nghiệp Nhựa Đức Hòa Hạ, Long An',
      companyName: 'Công ty TNHH Nhựa Minh Hùng',
      taxCode: '1100789456',
      note: 'Ống PVC, co 8P, T cầu, lơ, van khóa nước các loại phi 21-114',
      active: true,
      debt: 5800000
    },
    {
      code: 'NCC006',
      name: 'Công ty TNHH Điện Máy & Quạt Trần Panasonic - Điện Quang',
      phone: '028 3822 9900',
      email: 'cskh@panasonic-lighting.vn',
      address: '121 Pasteur, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh',
      companyName: 'Công ty TNHH Thiết Bị Điện & Chiếu Sáng Đại Thành',
      taxCode: '0309988771',
      note: 'Quạt trần 3 cánh, 5 cánh, quạt hút thông gió, đèn LED trần',
      active: true,
      debt: 11500000
    },
    {
      code: 'NCC007',
      name: 'Doanh Nghiệp Gạch Men Đá Mờ Nhập Khẩu Ceramic Art',
      phone: '0918 223 344',
      email: 'ceramic.art@interior.com',
      address: '455 Lý Thường Kiệt, Phường 8, Quận Tân Bình, TP. Hồ Chí Minh',
      companyName: 'Công ty Cổ Phần Xuất Nhập Khẩu Ceramic Art',
      taxCode: '0316543210',
      note: 'Gạch 5050 MH, 6060 đen trơn, gạch thẻ trang trí cao cấp',
      active: true,
      debt: 0
    },
    {
      code: 'NCC008',
      name: 'Xưởng Phụ Kiện Sắt Thép & Sơn Chống Rỉ An Phát',
      phone: '028 3765 9999',
      email: 'satthepanphat@gmail.com',
      address: 'Ấp 3, Xã Vĩnh Lộc A, Huyện Bình Chánh, TP. Hồ Chí Minh',
      companyName: 'Hộ Kinh Doanh Xưởng Cơ Khí An Phát',
      taxCode: '8023456711',
      note: 'Ngừng giao dịch chuyển sang đơn vị mới từ T9/2026',
      active: false,
      debt: 0
    }
  ];

  // Lấy các NCC hiện tại để tránh tạo trùng code
  const existingSuppliersRes = await fetch('http://localhost:3002/api/suppliers', { headers });
  const existingSuppliersData = await existingSuppliersRes.json();
  const existingSuppliers = existingSuppliersData.items || [];
  const supplierMap = new Map(existingSuppliers.map(s => [s.code, s]));

  for (const s of suppliersToCreate) {
    if (supplierMap.has(s.code)) {
      console.log(`- NCC ${s.code} (${s.name}) đã tồn tại.`);
    } else {
      const res = await fetch('http://localhost:3002/api/suppliers', {
        method: 'POST',
        headers,
        body: JSON.stringify(s)
      });
      if (res.ok) {
        const created = await res.json();
        supplierMap.set(s.code, created);
        console.log(`+ Đã tạo thành công NCC: ${created.code} - ${created.name}`);
      } else {
        console.error(`x Lỗi tạo NCC ${s.code}:`, await res.text());
      }
    }
  }

  // 4. Tạo Đơn nhập hàng (Purchase Orders)
  const sup1 = supplierMap.get('NCC001');
  const sup2 = supplierMap.get('NCC002');
  const sup3 = supplierMap.get('NCC003');
  const sup4 = supplierMap.get('NCC004');
  const sup5 = supplierMap.get('NCC005');
  const sup6 = supplierMap.get('NCC006');

  const purchasePayloads = [
    {
      supplierId: sup1?.id,
      paymentMethod: 'cash',
      paidAmount: 20300000,
      items: [
        { productId: pGach4080.id, code: pGach4080.code, name: pGach4080.name, unit: pGach4080.unit, quantity: 120, price: 145000, basePrice: 145000, total: 17400000 },
        { productId: pGach8080.id, code: pGach8080.code, name: pGach8080.name, unit: pGach8080.unit, quantity: 80, price: 230000, basePrice: 230000, total: 18400000 }
      ],
      shouldComplete: true
    },
    {
      supplierId: sup2?.id,
      paymentMethod: 'bank',
      paidAmount: 19800000,
      items: [
        { productId: pBonNuoc.id, code: pBonNuoc.code, name: pBonNuoc.name, unit: pBonNuoc.unit, quantity: 6, price: 2100000, basePrice: 2100000, total: 12600000 },
        { productId: pMangRua.id, code: pMangRua.code, name: pMangRua.name, unit: pMangRua.unit, quantity: 15, price: 480000, basePrice: 480000, total: 7200000 }
      ],
      shouldComplete: true
    },
    {
      supplierId: sup3?.id,
      paymentMethod: 'cash',
      paidAmount: 6850000,
      items: [
        { productId: pVInox.id, code: pVInox.code, name: pVInox.name, unit: pVInox.unit, quantity: 50, price: 85000, basePrice: 85000, total: 4250000 },
        { productId: pChauChan.id, code: pChauChan.code, name: pChauChan.name, unit: pChauChan.unit, quantity: 10, price: 720000, basePrice: 720000, total: 7200000 },
        { productId: pVoiLanh.id, code: pVoiLanh.code, name: pVoiLanh.name, unit: pVoiLanh.unit, quantity: 20, price: 180000, basePrice: 180000, total: 3600000 }
      ],
      shouldComplete: true
    },
    {
      supplierId: sup4?.id,
      paymentMethod: 'bank',
      paidAmount: 24750000,
      items: [
        { productId: pNgoiNippon.id, code: pNgoiNippon.code, name: pNgoiNippon.name, unit: pNgoiNippon.unit, quantity: 1500, price: 16500, basePrice: 16500, total: 24750000 }
      ],
      shouldComplete: true
    },
    {
      supplierId: sup6?.id,
      paymentMethod: 'cash',
      paidAmount: 20000,
      items: [
        { productId: pQuatTran.id, code: pQuatTran.code, name: pQuatTran.name, unit: pQuatTran.unit, quantity: 12, price: 960000, basePrice: 960000, total: 11520000 }
      ],
      shouldComplete: true
    },
    {
      supplierId: sup5?.id,
      paymentMethod: 'cash',
      paidAmount: 0,
      items: [
        { productId: pCo8P.id, code: pCo8P.code, name: pCo8P.name, unit: pCo8P.unit, quantity: 200, price: 7500, basePrice: 7500, total: 1500000 },
        { productId: pTCau.id, code: pTCau.code, name: pTCau.name, unit: pTCau.unit, quantity: 150, price: 12000, basePrice: 12000, total: 1800000 }
      ],
      shouldComplete: false // Draft
    }
  ];

  const createdPurchases = [];

  for (let i = 0; i < purchasePayloads.length; i++) {
    const payload = purchasePayloads[i];
    if (!payload.supplierId) continue;
    const res = await fetch('http://localhost:3002/api/purchases/documents', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      let doc = await res.json();
      console.log(`+ Đã tạo phiếu nhập: ${doc.code} (${doc.supplier?.name})`);
      if (payload.shouldComplete) {
        const completeRes = await fetch(`http://localhost:3002/api/purchases/documents/${doc.id}/complete`, {
          method: 'POST',
          headers
        });
        if (completeRes.ok) {
          doc = await completeRes.json();
          console.log(`  -> Đã hoàn thành phiếu nhập: ${doc.code}`);
        }
      }
      createdPurchases.push(doc);
    } else {
      console.error(`x Lỗi tạo phiếu nhập #${i + 1}:`, await res.text());
    }
  }

  // 5. Tạo Phiếu Trả hàng nhập (Purchase Returns)
  const completedPurchases = createdPurchases.filter(p => p.status === 'completed');
  console.log(`\n3. Tạo các phiếu Trả hàng nhập liên kết với ${completedPurchases.length} phiếu nhập đã hoàn thành...`);

  if (completedPurchases.length >= 4) {
    const returnScenarios = [
      {
        purchaseDocumentId: completedPurchases[0].id,
        supplierId: completedPurchases[0].supplier.id,
        paymentMethod: 'cash',
        note: 'Gạch bị nứt góc 10 mét do xô lệch trong thùng khi vận chuyển',
        items: [
          {
            ...completedPurchases[0].items[0],
            quantity: 10,
            price: 145000,
            total: 1450000
          }
        ],
        shouldComplete: true
      },
      {
        purchaseDocumentId: completedPurchases[1].id,
        supplierId: completedPurchases[1].supplier.id,
        paymentMethod: 'bank',
        note: '2 chậu rửa chén bị móp mép viền inox, hoàn tiền qua STK công ty',
        items: [
          {
            ...completedPurchases[1].items[1],
            quantity: 2,
            price: 480000,
            total: 960000
          }
        ],
        shouldComplete: true
      },
      {
        purchaseDocumentId: completedPurchases[2].id,
        supplierId: completedPurchases[2].supplier.id,
        paymentMethod: 'cash',
        note: 'Thân vòi bị xước lớp mạ chrome, đã hoàn tiền mặt tại quầy',
        items: [
          {
            ...completedPurchases[2].items[2],
            quantity: 3,
            price: 180000,
            total: 540000
          }
        ],
        shouldComplete: true
      },
      {
        purchaseDocumentId: completedPurchases[3].id,
        supplierId: completedPurchases[3].supplier.id,
        paymentMethod: 'cash',
        note: 'Biên bản nghiệm thu phát hiện 40 viên ngói nứt rạn khi hạ hàng xe ben',
        items: [
          {
            ...completedPurchases[3].items[0],
            quantity: 40,
            price: 16500,
            total: 660000
          }
        ],
        shouldComplete: false // Draft
      }
    ];

    for (let j = 0; j < returnScenarios.length; j++) {
      const scenario = returnScenarios[j];
      const res = await fetch('http://localhost:3002/api/orders/purchase-returns', {
        method: 'POST',
        headers,
        body: JSON.stringify(scenario)
      });
      if (res.ok) {
        let returnDoc = await res.json();
        console.log(`+ Đã tạo phiếu trả hàng nhập: ${returnDoc.code} (${returnDoc.supplier?.name})`);

        // Cập nhật số lượng trả
        const patchRes = await fetch(`http://localhost:3002/api/orders/purchase-returns/${returnDoc.id}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ items: scenario.items, note: scenario.note })
        });
        if (patchRes.ok) {
          returnDoc = await patchRes.json();
        }

        if (scenario.shouldComplete) {
          const compRes = await fetch(`http://localhost:3002/api/orders/purchase-returns/${returnDoc.id}/complete`, {
            method: 'POST',
            headers
          });
          if (compRes.ok) {
            returnDoc = await compRes.json();
            console.log(`  -> Đã hoàn thành phiếu trả hàng: ${returnDoc.code}`);
          } else {
            console.error(`  x Lỗi hoàn thành phiếu trả hàng ${returnDoc.code}:`, await compRes.text());
          }
        }
      } else {
        console.error(`x Lỗi tạo phiếu trả hàng #${j + 1}:`, await res.text());
      }
    }
  }

  // 6. Kiểm tra lại dữ liệu sau khi tạo xong
  const [finalSup, finalPur, finalRet] = await Promise.all([
    fetch('http://localhost:3002/api/suppliers', { headers }).then(r => r.json()),
    fetch('http://localhost:3002/api/purchases/documents', { headers }).then(r => r.json()),
    fetch('http://localhost:3002/api/orders/purchase-returns', { headers }).then(r => r.json())
  ]);

  console.log('\n--- KẾT QUẢ TỔNG HỢP MOCK DATA ---');
  console.log(`- Nhà cung cấp: ${finalSup.items?.length} NCC`);
  finalSup.items?.forEach(s => console.log(`  • [${s.code}] ${s.name} | Nợ: ${s.debt?.toLocaleString('vi-VN')}₫ | Mua: ${s.totalPurchases?.toLocaleString('vi-VN')}₫`));

  console.log(`\n- Đơn nhập hàng: ${finalPur.items?.length} phiếu`);
  finalPur.items?.forEach(p => console.log(`  • [${p.code}] ${p.supplier?.name} | Trạng thái: ${p.status} | Ngày: ${p.createdAt}`));

  console.log(`\n- Phiếu trả hàng nhập: ${finalRet.items?.length} phiếu`);
  finalRet.items?.forEach(r => console.log(`  • [${r.code}] ${r.supplier?.name} | Trạng thái: ${r.status} | Hoàn: ${r.items?.reduce((s, i) => s + (i.total || 0), 0)?.toLocaleString('vi-VN')}₫`));

  console.log('\n✅ Tạo mock data hoàn tất 100%!');
})();
