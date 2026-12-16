import { useRef } from 'react';
import { Button } from '@/components/Button';
import {
  ProductForm,
  type ProductFormInitialData,
  type ProductFormValues,
} from '@/components/cart/ProductForm';
import { BottomSheetModal } from '@/components/shared/BottomSheetModal';

export interface ProductFormSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  submitLabel: string;
  supermarket?: string;
  initialData?: ProductFormInitialData;
  isSubmitting?: boolean;
  onSubmit: (product: ProductFormValues) => void;
}

export function ProductFormSheet({
  open,
  onClose,
  title,
  submitLabel,
  supermarket,
  initialData,
  isSubmitting = false,
  onSubmit,
}: ProductFormSheetProps) {
  const submitRef = useRef<(() => void) | null>(null);

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title={title}
      dismissible={!isSubmitting}
      footer={
        <Button
          title={submitLabel}
          isLoading={isSubmitting}
          disabled={isSubmitting}
          onPress={() => submitRef.current?.()}
          variant="primary"
          size="lg"
          fullWidth
        />
      }
    >
      {supermarket ? (
        <ProductForm
          supermarket={supermarket}
          initialData={initialData}
          isSubmitting={isSubmitting}
          onSubmit={onSubmit}
          submitRef={submitRef}
          hideSubmitButton
        />
      ) : null}
    </BottomSheetModal>
  );
}
