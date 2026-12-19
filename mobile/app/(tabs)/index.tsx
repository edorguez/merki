import { AppRefreshControl } from '@/components/shared/AppRefreshControl';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { View, ScrollView } from 'react-native';
import { TopAppBar } from '@/components/shared/TopAppBar';
import { useState, useRef, useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { createHomeStyles } from '../../styles/homeStyles';
import { CreateCartSection } from '../../components/home/CreateCartSection';
import { BCVRateCard } from '../../components/home/BCVRateCard';
import type { BCVRateRef } from '../../store/bcvStore';
import {
  LatestCartsSection,
  type LatestCartsSectionRef,
} from '../../components/home/LatestCartsSection';
import { TipCard } from '../../components/home/TipCard';
import { FadeIn } from '../../components/shared/FadeIn';
import { AdBanner } from '../../components/ads/AdBanner';
import { useAppTheme } from '../../styles/theme';
import { useAuth } from '../../store/authStore';
import { savingsTips } from '../../utils/tips';

export default function HomeTab() {
  const theme = useAppTheme();
  const styles = createHomeStyles(theme);

  const { user } = useAuth();
  const router = useRouter();
  const cartsRef = useRef<LatestCartsSectionRef>(null);
  const bcvRef = useRef<BCVRateRef>(null);

  const [currentTipIndex, setCurrentTipIndex] = useState(0);
  useFocusEffect(
    useCallback(() => {
      setCurrentTipIndex(Math.floor(Math.random() * savingsTips.length));
    }, [])
  );

  const handleNextTip = useCallback(() => {
    setCurrentTipIndex(prev => (prev + 1) % savingsTips.length);
  }, []);

  const pull = usePullToRefresh(
    () => Promise.allSettled([cartsRef.current?.refresh(), bcvRef.current?.refresh()]),
    user?.id
  );

  const handleCartCreated = useCallback(
    (id: string) => {
      router.push({ pathname: '/(cart)/[id]', params: { id } });
      cartsRef.current?.refresh();
    },
    [router]
  );

  return (
    <View style={styles.container}>
      <TopAppBar logo />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<AppRefreshControl {...pull} />}
      >
        <FadeIn delay={0}>
          <CreateCartSection userId={user?.id} onCartCreated={handleCartCreated} />
        </FadeIn>

        <FadeIn delay={90}>
          <BCVRateCard ref={bcvRef} />
        </FadeIn>

        <AdBanner screen="home" />

        <FadeIn delay={180}>
          <LatestCartsSection ref={cartsRef} userId={user?.id} />
        </FadeIn>

        <FadeIn delay={270}>
          <View style={styles.section}>
            <TipCard
              title="Tip de Ahorro"
              text={savingsTips[currentTipIndex]}
              onPress={handleNextTip}
            />
          </View>
        </FadeIn>
      </ScrollView>
    </View>
  );
}
