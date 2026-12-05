import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useAction } from '../utils/useAction';

const PHONE_RE = /^\+[1-9]\d{7,14}$/;

export function useLoginController() {
  const { signIn } = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const action = useAction(() => signIn(phone.trim(), password));

  const submit = () => {
    if (!PHONE_RE.test(phone.replace(/[\s()-]/g, ''))) return action.setError('Enter a phone number with country code, such as +919876543210');
    if (password.length < 6) return action.setError('Password must be at least 6 characters');
    action.run();
  };

  return { phone, setPhone, password, setPassword, submit, loading: action.loading, error: action.error };
}

export function useRegisterController() {
  const { signUp, verifyPhone, resendPhoneCode } = useAuth();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [farmLocation, setFarmLocation] = useState('');
  const [phone, setPhone] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [pendingPhone, setPendingPhone] = useState(null);
  const action = useAction(async () => {
    const result = await signUp(name.trim(), username.trim().toLowerCase(), phone.trim(), password, { farmLocation: farmLocation.trim() });
    if (result?.needsPhoneVerification) setPendingPhone(result.phone);
  });
  const verifyAction = useAction(async () => {
    await verifyPhone(pendingPhone, verificationCode, { name: name.trim(), username: username.trim().toLowerCase(), farmLocation: farmLocation.trim() });
    setPendingPhone(null);
  });
  const resendAction = useAction(() => resendPhoneCode(pendingPhone));

  const submit = () => {
    if (!name.trim()) return action.setError('Enter your name');
    if (!/^[a-z0-9_]{3,24}$/i.test(username.trim())) return action.setError('Username must be 3–24 letters, numbers, or underscores');
    if (!PHONE_RE.test(phone.replace(/[\s()-]/g, ''))) return action.setError('Enter a phone number with country code, such as +919876543210');
    if (password.length < 8) return action.setError('Password must be at least 8 characters');
    action.run();
  };

  return {
    name, setName, username, setUsername, phone, setPhone, password, setPassword,
    farmLocation, setFarmLocation, verificationCode, setVerificationCode,
    pendingPhone, verify: () => verifyAction.run(),
    resendCode: () => resendAction.run(),
    submit, loading: action.loading || verifyAction.loading,
    resending: resendAction.loading,
    error: verifyAction.error || resendAction.error || action.error,
  };
}
