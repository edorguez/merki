import { View } from 'react-native';
import { BottomNav } from '../kit/ui/bottom-nav';
import { Icon } from '../shared/Icon';
import { useAppTheme } from '../../styles/theme';

interface CartActionsNavProps {
  onAdd: () => void;
  onComplete: () => void;
  onScan: () => void;
}

export function CartActionsNav({ onAdd, onComplete, onScan }: CartActionsNavProps) {
  const theme = useAppTheme();
  return (
    <View
      pointerEvents="box-none"
      style={{
        alignItems: 'center',
        paddingHorizontal: theme.spacing.md,
      }}
    >
      <BottomNav
        variant="floating"
        homeIndicator={false}
        bottomInset={0}
        value=""
        accent={theme.colors.primary}
        style={{ width: '100%', maxWidth: 432, marginHorizontal: 0 }}
        items={[
          {
            key: 'add',
            label: 'Agregar',
            icon: ({ size, color }) => <Icon name="add" size={size} color={color} />,
          },
          {
            key: 'complete',
            label: 'Completar Carrito',
            action: true,
            icon: ({ size, color }) => <Icon name="shopping-cart" size={size} color={color} />,
          },
          {
            key: 'scan',
            label: 'Escanear',
            icon: ({ size, color }) => <Icon name="camera-alt" size={size} color={color} />,
          },
        ]}
        onAction={key => {
          if (key === 'complete') onComplete();
        }}
        onValueChange={key => {
          if (key === 'add') onAdd();
          else if (key === 'scan') onScan();
        }}
      />
    </View>
  );
}
