import { OnboardingStep } from '../../components/onboarding/OnboardingStep';
import { WAVING_MERKI } from '../../components/onboarding/IllustratedHero';

export default function OnboardingStep1() {
  return (
    <OnboardingStep
      {...WAVING_MERKI}
      title="¡Hola! Soy"
      titleAccent="Merki"
      subtitle="Agrega productos a tu carrito y lleva la cuenta mientras compras."
    />
  );
}
