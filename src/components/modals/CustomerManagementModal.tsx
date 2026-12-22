import { CustomerCreateModal } from "./CustomerCreateModal";

type CustomerManagementModalProps = {
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    code?: string;
    phone?: string;
    email?: string;
    address?: string;
    note?: string;
    group?: string;
  }) => void | Promise<void>;
  isSubmitting?: boolean;
  initialData?: {
    name?: string;
    code?: string;
    phone?: string;
    email?: string;
    address?: string;
    note?: string;
    group?: string;
  };
  existingGroups?: string[];
};

export function CustomerManagementModal(props: CustomerManagementModalProps) {
  return <CustomerCreateModal {...props} />;
}
