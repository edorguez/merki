import { sidebarContent } from '../../constants/admin/content'
import { brandAssets } from '../../constants/home/content'
import { MaterialIcon } from '../shared/MaterialIcon'
import styles from './HeaderBar.module.scss'

interface HeaderBarProps {
  onToggle: () => void
}

export function HeaderBar({ onToggle }: HeaderBarProps) {
  return (
    <div className={styles.bar}>
      <button type="button" className={styles.hamburger} onClick={onToggle} aria-label="Abrir menú">
        <MaterialIcon name="menu" />
      </button>
      <img src={brandAssets.logo} alt={sidebarContent.title} width="73" height="28" className={styles.logo} />
    </div>
  )
}
