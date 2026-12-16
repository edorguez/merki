import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { View, Text } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Card } from '@/components/kit/ui/card';
import { Select } from '@/components/kit/ui/select';
import { FloatingInput } from '@/components/kit/ui/floating-input';
import { Switch } from '@/components/kit/ui/switch';
import { CurrencyFields } from '@/components/shared/CurrencyFields';
import { Icon } from '@/components/shared/Icon';
import { createCardStyles } from '@/styles/cards';
import { floatingInputProps } from '@/styles/inputs';
import { useAppTheme } from '../../styles/theme';
import { Button } from '../Button';
import { Skeleton } from '../shared/Skeleton';
import { useCartStore } from '../../store/cartStore';
import { getAllSupermarkets } from '../../services/supermarketService';
import { createCart } from '../../services/cartService';

import { validateName, sanitizeName } from '../../utils/validation';
import { roundCurrency } from '../../utils/priceUtils';
import { useBCV } from '../../store/bcvStore';
import type { SupermarketOption } from '../../services/supermarketService';

const CUSTOM_ONLY: SupermarketOption[] = [
  { id: 'other', name: 'Otro', icon: 'add-circle', selected: true },
];

interface CreateCartSectionProps {
  userId?: string;
  onCartCreated: (cartId: string) => void;
}

export function CreateCartSection({ userId, onCartCreated }: CreateCartSectionProps) {
  const theme = useAppTheme();
  const cardStyles = useMemo(() => createCardStyles(theme), [theme]);

  const [supermarkets, setSupermarkets] = useState<SupermarketOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [budgetBs, setBudgetBs] = useState<number | null>(null);
  const [budgetUsd, setBudgetUsd] = useState<number | null>(null);
  const [topCurrency, setTopCurrency] = useState<'BS' | 'USD'>('BS');
  const { rate } = useBCV();
  const exchangeRate = rate?.usdRate ?? 0;
  const [customMarketName, setCustomMarketName] = useState('');
  const [marketId, setMarketId] = useState<string>();
  const selectedSupermarket = supermarkets.find(s => s.id === marketId) ?? supermarkets[0];
  const isCustom = selectedSupermarket?.id === 'other';
  const marketOptions = useMemo(
    () =>
      supermarkets.map(market => ({
        label: market.id === 'other' ? 'Agregar supermercado' : market.name,
        value: market.id,
        hideOnSearch: market.id === 'other',
        icon: (
          <Icon
            name={market.id === 'other' ? 'add-circle' : 'store'}
            size={18}
            color={theme.colors.textSecondary}
          />
        ),
      })),
    [supermarkets, theme]
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [withBudget, setWithBudget] = useState(true);

  const submitting = useRef(false);
  const resetOnFocusRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const resetForm = useCallback(() => {
    setWithBudget(true);
    setBudgetBs(null);
    setBudgetUsd(null);
    setCustomMarketName('');
    setMarketId(undefined);
    setTopCurrency('BS');
    setFieldErrors({});
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (resetOnFocusRef.current) {
        resetOnFocusRef.current = false;
        resetForm();
      }
    }, [resetForm])
  );

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    void getAllSupermarkets(userId)
      .then(data => {
        if (mounted) setSupermarkets(data.length ? data : CUSTOM_ONLY);
      })
      .catch(() => {
        if (mounted) setSupermarkets(CUSTOM_ONLY);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [userId]);

  const bsEditable = topCurrency === 'BS';

  const { addCart, setActiveCart } = useCartStore();

  const clearError = (key: string) => {
    setFieldErrors(prev => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const selectMarket = (id: string) => {
    setMarketId(id);
    clearError('supermarket');
    clearError('customMarketName');
  };

  const handleStartList = async () => {
    if (submitting.current) return;
    const errors: Record<string, string> = {};

    if (!selectedSupermarket) {
      errors.supermarket = 'Selecciona un supermercado';
    }

    let finalName: string | undefined;
    let finalSupermarketId: string | undefined;
    if (selectedSupermarket?.id === 'other') {
      const nameErr = validateName(customMarketName);
      if (nameErr) {
        errors.customMarketName = nameErr;
      } else {
        finalName = sanitizeName(customMarketName);
      }
    } else if (selectedSupermarket) {
      finalSupermarketId = selectedSupermarket.id;
      finalName = selectedSupermarket.name;
    }

    const hasBudget = withBudget;
    const bsAmount = budgetBs ?? 0;
    const usdAmount = budgetUsd ?? 0;

    if (hasBudget) {
      if (bsEditable) {
        if (bsAmount <= 0) {
          errors.budget = 'Ingresa un presupuesto en Bolívares';
        }
      } else {
        if (usdAmount <= 0) {
          errors.budget = 'Ingresa un presupuesto en USD';
        }
      }

      if (exchangeRate <= 0) {
        errors.budget = 'Tasa BCV no disponible, intenta de nuevo';
      }
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    let finalBs = bsAmount;
    let finalUsd = usdAmount;

    if (hasBudget) {
      if (bsEditable && finalBs > 0 && finalUsd <= 0 && exchangeRate > 0) {
        finalUsd = roundCurrency(finalBs / exchangeRate);
      } else if (!bsEditable && finalUsd > 0 && finalBs <= 0 && exchangeRate > 0) {
        finalBs = roundCurrency(finalUsd * exchangeRate);
      }
      finalBs = roundCurrency(finalBs);
      finalUsd = roundCurrency(finalUsd);
    }

    submitting.current = true;
    setIsSubmitting(true);
    try {
      const result = await createCart(
        {
          supermarketId: finalSupermarketId,
          supermarketName: finalName,
          newSupermarket: finalSupermarketId ? undefined : { name: finalName || '' },
          hasBudget,
          budgetBs: hasBudget ? finalBs : null,
          budgetUsd: hasBudget ? finalUsd : null,
        },
        userId
      );

      const cartName = `${finalName || "Plaza's"} - ${new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`;

      addCart({
        id: result.id,
        localId: result.id.startsWith('local_') ? result.id : undefined,
        name: cartName,
        supermarket: finalName || "Plaza's",
        supermarketId: result.supermarketId,
        products: [],
        totalBs: 0,
        totalUsd: 0,
        hasBudget: result.hasBudget,
        budgetBs: result.budgetBs,
        budgetUsd: result.budgetUsd,
      });
      setActiveCart(result.id);
      resetOnFocusRef.current = true;
      onCartCreated(result.id);

      void getAllSupermarkets(userId)
        .then(updatedMarkets => {
          if (mountedRef.current) {
            setSupermarkets(updatedMarkets.length ? updatedMarkets : CUSTOM_ONLY);
          }
        })
        .catch(() => {});
    } catch {
      if (__DEV__) {
        console.error('Error al crear el carrito');
      }
    } finally {
      submitting.current = false;
      if (mountedRef.current) setIsSubmitting(false);
    }
  };

  const { colors, spacing, typography } = theme;
  return (
    <Card style={cardStyles.base} padding={spacing.md} gap={spacing.md}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View
          style={{
            backgroundColor: colors.primaryContainer,
            borderRadius: theme.borderRadius.md,
            padding: spacing.xs,
          }}
        >
          <Icon name="add-shopping-cart" size={theme.iconSize.md} color={colors.primaryPressed} />
        </View>
        <Text
          accessibilityRole="header"
          style={{
            color: colors.onSurface,
            fontSize: typography.fontSize.lg,
            fontWeight: typography.fontWeight.bold,
          }}
        >
          Nuevo carrito
        </Text>
      </View>
      {isLoading ? (
        <>
          <Skeleton height={spacing.xxl} radius={theme.borderRadius.md} />
          <Skeleton height={spacing.xxl} radius={theme.borderRadius.md} />
          <Skeleton height={spacing.xxl} radius={theme.borderRadius.md} />
        </>
      ) : (
        <>
          <Select
            {...floatingInputProps}
            label="Supermercado"
            presentation="sheet"
            searchable
            searchPlaceholder="Buscar supermercado"
            emptyText="Puedes agregarlo a tu carrito."
            renderSearchAction={(query, close) => (
              <Button
                title="Agregar supermercado"
                size="sm"
                style={{ marginTop: spacing.sm }}
                onPress={() => {
                  selectMarket('other');
                  setCustomMarketName(query);
                  close();
                }}
              />
            )}
            options={marketOptions}
            value={selectedSupermarket?.id}
            onValueChange={selectMarket}
            disabled={isSubmitting}
            error={fieldErrors.supermarket}
          />
          {isCustom ? (
            <FloatingInput
              {...floatingInputProps}
              label="Nombre del supermercado"
              placeholder="Ej. Plan Suárez"
              clearable
              editable={!isSubmitting}
              value={customMarketName}
              onChangeText={text => {
                setCustomMarketName(text);
                clearError('customMarketName');
              }}
              error={fieldErrors.customMarketName}
              left={<Icon name="store" size={18} color={colors.textSecondary} />}
            />
          ) : null}
          <Switch
            label="Usar presupuesto"
            value={withBudget}
            onValueChange={setWithBudget}
            disabled={isSubmitting}
            accent={colors.primary}
            style={{
              borderTopWidth: 1,
              borderTopColor: colors.stoneSurface,
              paddingTop: spacing.sm,
            }}
          />
          {withBudget ? (
            <CurrencyFields
              kind="budget"
              currency={topCurrency}
              onCurrencyChange={next => {
                setTopCurrency(next);
                clearError('budget');
              }}
              bs={budgetBs}
              usd={budgetUsd}
              onAmountsChange={(bs, usd) => {
                setBudgetBs(bs);
                setBudgetUsd(usd);
                clearError('budget');
              }}
              exchangeRate={exchangeRate}
              disabled={isSubmitting}
              error={fieldErrors.budget}
            />
          ) : null}
          <Button
            title="Crear carrito"
            onPress={handleStartList}
            size="lg"
            fullWidth
            isLoading={isSubmitting}
            disabled={isSubmitting}
            trailingIcon={
              <Icon name="arrow-forward" size={theme.iconSize.md} color={colors.onPrimary} />
            }
          />
        </>
      )}
    </Card>
  );
}
