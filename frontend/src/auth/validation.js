const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateAuth(mode, values) {
  const errors = {};
  const email = values.email.trim();
  if (mode === 'register' && (!values.name.trim() || values.name.trim().length > 120)) errors.name = 'nameError';
  if (!(EMAIL.test(email) || (mode==='login' && /^[1-9]\d{7,14}$/.test(email.replace(/[\s()-]/g,'').replace(/^\+/,'')))) || email.length > 254) errors.email = 'emailError';
  const count = [...values.password].length;
  if (count < (mode === 'register' ? 15 : 1) || count > 128) {
    errors.password = mode === 'register' ? 'passwordError' : 'loginPasswordError';
  }
  if (mode === 'register' && (!values.confirmPassword || values.confirmPassword !== values.password)) errors.confirmPassword = 'matchError';
  return errors;
}
