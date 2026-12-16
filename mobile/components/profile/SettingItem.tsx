import { ListItem } from '../kit/ui/list-item';
import { Icon } from '../shared/Icon';
import { useAppTheme } from '@/styles/theme';
export function SettingItem({
  title,
  icon,
  onPress,
  destructive,
  disabled,
}: {
  title: string;
  icon: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <ListItem
      title={title}
      leading={
        <Icon name={icon} size={20} color={destructive ? colors.error : colors.primaryText} />
      }
      destructive={destructive}
      disabled={disabled}
      onPress={onPress}
    />
  );
}
