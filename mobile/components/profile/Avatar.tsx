import { Image } from 'react-native';
import { Avatar as KitAvatar } from '../kit/ui/avatar';
import defaultAvatar from '../../assets/profile/user.png';
export function Avatar({ uri, size = 84, name }: { uri?: string; size?: number; name?: string }) {
  return (
    <KitAvatar
      src={uri || Image.resolveAssetSource(defaultAvatar)?.uri}
      name={name || 'Usuario'}
      size={size}
      ring="accent"
    />
  );
}
