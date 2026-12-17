import { useAppTheme } from '../../styles/theme';
import { Button } from '../Button';
import { Icon } from '../shared/Icon';

interface NextButtonProps {
  onPress: () => void;
  title?: string;
}

export function NextButton({ onPress, title = 'Siguiente' }: NextButtonProps) {
  const theme = useAppTheme();
  return (
    <Button
      title={title}
      onPress={onPress}
      size="lg"
      fullWidth
      trailingIcon={
        <Icon name="arrow-forward" size={theme.iconSize.md} color={theme.colors.onPrimary} />
      }
    />
  );
}
