import { OnboardingStep } from '../../components/onboarding/OnboardingStep';
import IMAGE from '../../assets/onboarding/merki_scan.png';

export default function OnboardingStep3() {
  return (
    <OnboardingStep
      image={IMAGE}
      bounds={{ handles: 8, feet: 2254, height: 2286 }}
      title="Registra precios"
      titleAccent="con una foto"
      subtitle="Apunta a la etiqueta y guarda el precio en Bs o USD."
    />
  );
}
