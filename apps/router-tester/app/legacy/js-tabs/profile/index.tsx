import { DemoButton, DemoScreen } from '../../../../components/demo-screen';

export default function Profile() {
  return (
    <DemoScreen title="Profile">
      <DemoButton
        testID="e2e-goto-profile-details"
        href="/legacy/js-tabs/profile/details"
        title="Go to Profile Details"
      />
      <DemoButton testID="e2e-goto-home" href="/legacy/js-tabs" title="Go to Home" />
    </DemoScreen>
  );
}
