import { OnboardingStep } from '../../components/onboarding/OnboardingStep';
import IMAGE from '../../assets/onboarding/merki_calculator.png';

export default function OnboardingStep2() {
  return (
    <OnboardingStep
      image={IMAGE}
      bounds={{ handles: 652, feet: 4084, height: 4096 }}
      title="Tu total en"
      titleAccent="Bs y dólares"
      subtitle="Cada vez que agregas un producto, ves cuánto llevas en las dos monedas."
    />
  );
}
