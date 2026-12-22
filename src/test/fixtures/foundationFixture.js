export function buildTestFoundationSnapshot() {
  const products = [
    {
      id: 'prod-001',
      code: '8936130110017',
      name: 'Keo dán gạch Weber 1kg',
      unit: 'kg',
      basePrice: 35000,
      price: 35000,
      averageCost: 20000,
      category: 'Keo',
      stockOnHand: 100,
      productType: 'goods',
      active: true
    },
    {
      id: 'prod-002',
      code: 'SP000002',
      name: 'Gạch Prime 30x60',
      unit: 'hộp',
      basePrice: 150000,
      price: 150000,
      averageCost: 100000,
      category: 'Gạch',
      stockOnHand: 50,
      productType: 'goods',
      active: true
    },
    {
      id: 'prod-008',
      code: 'SP000008',
      name: 'Keo dán gạch Griston 25kg',
      unit: 'bao',
      basePrice: 250000,
      price: 250000,
      averageCost: 150000,
      category: 'Keo',
      stockOnHand: 20,
      productType: 'goods',
      active: true
    }
  ];

  for (let i = 3; i <= 15; i++) {
    if (i === 8) continue;
    const num = String(i).padStart(3, '0');
    products.push({
      id: `prod-${num}`,
      code: `SP000${num}`,
      name: `Sản phẩm mẫu ${num}`,
      unit: 'cái',
      basePrice: 100000,
      price: 100000,
      averageCost: 60000,
      category: 'Khác',
      stockOnHand: 20,
      productType: 'goods',
      active: true
    });
  }

  const customers = [
    {
      id: 'guest-new',
      code: 'KH_MOI',
      name: 'Khách lẻ',
      debt: 0,
      creator: 'System',
      createdAt: '2026-04-24T09:00:00.000Z'
    },
    {
      id: 'kh-001135',
      code: 'KH001135',
      name: 'A Bình Thủ Thừa-A Tuấn',
      debt: 300000,
      phone: '0901234567',
      creator: 'System',
      createdAt: '2026-04-24T09:00:00.000Z'
    },
    {
      id: 'kh-002341',
      code: 'KH002341',
      name: 'A CHIẾN',
      debt: 2013600,
      phone: '0902345678',
      creator: 'System',
      createdAt: '2026-04-24T09:00:00.000Z'
    },
    {
      id: 'kh-003006',
      code: 'KH003006',
      name: 'A THẮNG',
      debt: 0,
      phone: '0903456789',
      creator: 'System',
      createdAt: '2026-04-24T09:00:00.000Z'
    },
    {
      id: 'kh-ui-return',
      code: 'KH_UI_RET',
      name: 'Khách đổi trả',
      debt: 0,
      phone: '0904567890',
      creator: 'System',
      createdAt: '2026-04-24T09:00:00.000Z'
    },
    {
      id: 'kh-test',
      code: 'KH_TEST',
      name: 'Khách test',
      debt: 0,
      phone: '0905678901',
      creator: 'System',
      createdAt: '2026-04-24T09:00:00.000Z'
    }
  ];

  const suppliers = [
    {
      id: 'sup-003',
      code: 'NCC003',
      name: 'GRISTON CERAMICS',
      debt: 0,
      phone: '0909999999'
    },
    {
      id: 'sup-001',
      code: 'NCC001',
      name: 'Nhà cung cấp 1',
      debt: 0,
      phone: '0901111111'
    },
    {
      id: 'sup-002',
      code: 'NCC002',
      name: 'Nhà cung cấp 2',
      debt: 0,
      phone: '0902222222'
    }
  ];

  const completedSalesInvoices = [
    {
      id: 'hd-9446',
      code: 'HD009446',
      kind: 'sales',
      status: 'completed',
      isHistorical: true,
      customerId: 'kh-001135',
      customer: customers.find((c) => c.id === 'kh-001135'),
      staff: 'Admin',
      total: 500000,
      paidAmount: 200000,
      discount: 0,
      fee: 0,
      paymentMethod: 'debt',
      createdAt: '2026-04-24T10:00:00.000Z',
      completedAt: '2026-04-24T10:00:00.000Z',
      items: [
        {
          id: 'hd-9446-line-1',
          slotIndex: 1,
          index: 1,
          baseLineId: 'hd-9446-line-1',
          productId: 'prod-001',
          code: '8936130110017',
          name: 'Keo dán gạch Weber 1kg',
          unit: 'kg',
          quantity: 3,
          price: 35000,
          total: 105000,
          originQuantity: 3
        },
        {
          id: 'hd-9446-line-2',
          slotIndex: 2,
          index: 2,
          baseLineId: 'hd-9446-line-2',
          productId: 'prod-002',
          code: 'SP000002',
          name: 'Gạch Prime 30x60',
          unit: 'hộp',
          quantity: 30,
          price: 150000,
          total: 4500000,
          originQuantity: 30
        }
      ]
    },
    {
      id: 'hd-9444',
      code: 'HD009444',
      kind: 'sales',
      status: 'completed',
      isHistorical: true,
      customerId: 'kh-002341',
      customer: customers.find((c) => c.id === 'kh-002341'),
      staff: 'Admin',
      total: 2013600,
      paidAmount: 0,
      discount: 0,
      fee: 0,
      paymentMethod: 'debt',
      createdAt: '2026-04-24T11:00:00.000Z',
      completedAt: '2026-04-24T11:00:00.000Z',
      items: [
        {
          id: 'hd-9444-line-1',
          slotIndex: 1,
          index: 1,
          baseLineId: 'hd-9444-line-1',
          productId: 'prod-001',
          code: '8936130110017',
          name: 'Keo dán gạch Weber 1kg',
          unit: 'kg',
          quantity: 10,
          price: 201360,
          total: 2013600,
          originQuantity: 10
        }
      ]
    },
    {
      id: 'hd-9445',
      code: 'HD009445',
      kind: 'sales',
      status: 'completed',
      isHistorical: true,
      customerId: 'kh-003006',
      customer: customers.find((c) => c.id === 'kh-003006'),
      staff: 'Admin',
      total: 165000,
      paidAmount: 165000,
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      createdAt: '2026-04-24T12:00:00.000Z',
      completedAt: '2026-04-24T12:00:00.000Z',
      items: [
        {
          id: 'hd-9445-line-1',
          slotIndex: 1,
          index: 1,
          baseLineId: 'hd-9445-line-1',
          productId: 'prod-001',
          code: '8936130110017',
          name: 'Keo dán gạch Weber 1kg',
          unit: 'kg',
          quantity: 1,
          price: 115000,
          total: 115000,
          originQuantity: 1
        },
        {
          id: 'hd-9445-line-2',
          slotIndex: 2,
          index: 2,
          baseLineId: 'hd-9445-line-2',
          productId: 'prod-002',
          code: 'SP000002',
          name: 'Gạch Prime 30x60',
          unit: 'hộp',
          quantity: 1,
          price: 50000,
          total: 50000,
          originQuantity: 1
        }
      ]
    },
    {
      id: 'hd-001',
      code: 'HD000001',
      kind: 'sales',
      status: 'completed',
      isHistorical: true,
      customerId: 'kh-001135',
      customer: customers.find((c) => c.id === 'kh-001135'),
      staff: 'Admin',
      total: 100000,
      paidAmount: 100000,
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      createdAt: '2026-04-24T13:00:00.000Z',
      completedAt: '2026-04-24T13:00:00.000Z',
      items: []
    },
    {
      id: 'hd-002',
      code: 'HD000002',
      kind: 'sales',
      status: 'completed',
      isHistorical: true,
      customerId: 'kh-002341',
      customer: customers.find((c) => c.id === 'kh-002341'),
      staff: 'Admin',
      total: 200000,
      paidAmount: 200000,
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      createdAt: '2026-04-24T14:00:00.000Z',
      completedAt: '2026-04-24T14:00:00.000Z',
      items: []
    }
  ];

  const returnableInvoices = completedSalesInvoices.map((inv) => ({
    id: inv.id,
    code: inv.code,
    customerName: inv.customer?.name ?? 'Khách',
    total: inv.total,
    createdAt: inv.createdAt
  }));

  const documents = [
    ...completedSalesInvoices,
    {
      id: 'invoice-1',
      code: 'HD_TAM_001',
      kind: 'sales',
      status: 'draft',
      customerId: 'kh-001135',
      customer: customers.find((c) => c.id === 'kh-001135'),
      items: [
        {
          id: 'inv1-item-1',
          slotIndex: 1,
          index: 1,
          productId: 'prod-001',
          code: '8936130110017',
          name: 'Keo dán gạch Weber 1kg',
          unit: 'kg',
          quantity: 1,
          price: 115000,
          total: 115000
        }
      ],
      total: 115000,
      paidAmount: 0,
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      createdAt: '2026-04-24T09:00:00.000Z'
    },
    {
      id: 'invoice-2',
      code: 'HD_TAM_002',
      kind: 'sales',
      status: 'draft',
      customerId: 'guest-new',
      customer: customers.find((c) => c.id === 'guest-new'),
      items: [],
      total: 0,
      paidAmount: 0,
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      createdAt: '2026-04-24T09:00:00.000Z'
    },
    {
      id: 'return-1',
      code: 'TH_TAM_001',
      kind: 'return',
      status: 'draft',
      referenceDocumentId: 'hd-9446',
      customerId: 'kh-002341',
      customer: customers.find((c) => c.id === 'kh-002341'),
      items: [
        {
          id: 'ret1-item-1',
          slotIndex: 1,
          index: 1,
          baseLineId: 'hd-9446-line-1',
          productId: 'prod-001',
          code: '8936130110017',
          name: 'Keo dán gạch Weber 1kg',
          unit: 'kg',
          quantity: 0,
          originQuantity: 3,
          price: 35000,
          total: 0
        },
        {
          id: 'ret1-item-2',
          slotIndex: 2,
          index: 2,
          baseLineId: 'hd-9446-line-2',
          productId: 'prod-002',
          code: 'SP000002',
          name: 'Gạch Prime 30x60',
          unit: 'hộp',
          quantity: 1,
          originQuantity: 30,
          price: 150000,
          total: 150000
        }
      ],
      total: 150000,
      paidAmount: 0,
      discount: 0,
      fee: 0,
      paymentMethod: 'cash',
      createdAt: '2026-04-24T09:00:00.000Z'
    }
  ];

  const purchaseDocuments = [
    {
      id: 'pn-000151',
      code: 'PN000151',
      kind: 'purchase',
      status: 'draft',
      supplierId: 'sup-003',
      supplier: suppliers.find((s) => s.id === 'sup-003'),
      items: [],
      total: 100000,
      paidAmount: 0,
      createdAt: '2026-04-24T10:00:00.000Z'
    }
  ];

  const purchaseReturnOrders = [
    {
      id: 'prn-000011',
      code: 'THN000011',
      kind: 'purchase-return',
      status: 'draft',
      supplierId: 'sup-003',
      supplier: suppliers.find((s) => s.id === 'sup-003'),
      items: [],
      total: 50000,
      createdAt: '2026-04-24T10:00:00.000Z'
    }
  ];

  const customerDebtEntries = [
    {
      id: 'debt-hd-9446',
      customerId: 'kh-001135',
      documentId: 'hd-9446',
      documentCode: 'HD009446',
      entryType: 'sales_debt',
      amount: 300000,
      direction: 'increase',
      createdAt: '2026-04-24T10:00:00.000Z',
      note: 'Công nợ phát sinh từ hóa đơn bán HD009446'
    },
    {
      id: 'debt-hd-9444',
      customerId: 'kh-002341',
      documentId: 'hd-9444',
      documentCode: 'HD009444',
      entryType: 'sales_debt',
      amount: 2013600,
      direction: 'increase',
      createdAt: '2026-04-24T11:00:00.000Z',
      note: 'Công nợ phát sinh từ hóa đơn bán HD009444'
    }
  ];

  const inventorySnapshots = products.map((product) => ({
    productId: product.id,
    warehouseCode: 'KHO_CHUNG',
    code: product.code,
    name: product.name,
    stockOnHand: product.stockOnHand
  }));

  return {
    customers,
    products,
    suppliers,
    returnableInvoices,
    completedSalesInvoices,
    purchaseReturnOrders,
    documents,
    purchaseDocuments,
    customerDebtEntries,
    supplierDebtEntries: [],
    cashbookEntries: [],
    cashbookSequence: 0,
    businessOrders: [],
    staff: [],
    warehouses: [{ code: 'KHO_CHUNG', name: 'Kho chung', active: true, isDefault: true }],
    settings: { allowNegativeStock: true, requirePinForPos: true },
    inventoryChecks: [],
    inventorySnapshots,
    inventoryMovements: [],
    sequence: 20,
    purchaseSequence: 152,
    customerSequence: customers.length,
    productSequence: products.length,
    paymentSequence: 0,
    supplierSequence: suppliers.length
  };
}
