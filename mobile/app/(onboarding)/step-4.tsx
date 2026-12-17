import { OnboardingStep } from '../../components/onboarding/OnboardingStep';
import IMAGE from '../../assets/onboarding/merki_checkout.png';

export default function OnboardingStep4() {
  return (
    <OnboardingStep
      image={IMAGE}
      bounds={{ handles: 10, feet: 1836, height: 2286 }}
      title="Sin sorpresas"
      titleAccent="en la caja"
      subtitle="Antes de pagar, revisa tu carrito y comprueba cuánto vas a gastar."
    />
  );
}
