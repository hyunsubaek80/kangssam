(() => {
  const config = window.REPAIR_APP_CONFIG || {};
  const setup = document.querySelector('#auth-setup');
  const message = document.querySelector('#auth-message');
  const shell = document.querySelector('#auth-shell');
  const app = document.querySelector('.app-shell');
  const configured = config.supabaseUrl?.startsWith('https://') && !config.supabaseUrl.includes('YOUR_PROJECT') && config.supabaseAnonKey && !config.supabaseAnonKey.includes('YOUR_SUPABASE');
  let client = null;
  let authMode = 'login';
  if (configured && window.supabase?.createClient) {
    client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
    window.repairSupabase = client;
    setup.classList.add('hidden');
    initializeSession();
  }

  function setMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle('error', isError);
  }
  function showMode(mode) {
    authMode = mode;
    document.querySelector('#login-form').classList.toggle('hidden', mode !== 'login');
    document.querySelector('#signup-form').classList.toggle('hidden', mode !== 'signup');
    document.querySelector('#auth-title').textContent = mode === 'login' ? '직원 로그인' : '직원 회원가입';
    document.querySelector('#auth-description').textContent = mode === 'login' ? '강쌤철물 내부 직원 전용 시스템입니다.' : '가입 후 관리자의 승인이 완료되면 사용할 수 있습니다.';
    setMessage('');
  }
  function enterApp(profile, rows) {
    document.querySelector('#user-name').textContent = profile.display_name || '직원';
    document.querySelector('#user-avatar').textContent = (profile.display_name || '직원').trim().slice(0, 1);
    document.querySelector('#user-role').textContent = ({admin: '관리자', dispatcher: '접수 담당자', technician: '수리기사'})[profile.role] || '내부 직원';
    shell.classList.add('hidden');
    app.classList.remove('hidden');
    window.initRepairAdmin(rows.map(row => row.data), profile.display_name || '직원', profile.role, profile.id);
  }
  async function initializeSession() {
    const { data: { session } } = await client.auth.getSession();
    if (session) await acceptSession(session.user);
    else { shell.classList.remove('hidden'); app.classList.add('hidden'); }
    client.auth.onAuthStateChange((_event, sessionNow) => {
      if (!sessionNow) { shell.classList.remove('hidden'); app.classList.add('hidden'); }
    });
  }
  async function acceptSession(user) {
    const { data: profile, error: profileError } = await client.from('repair_profiles').select('display_name,role,approved').eq('id', user.id).single();
    if (profileError || !profile) { await client.auth.signOut(); setMessage('직원 정보를 확인할 수 없습니다. 관리자에게 문의해 주세요.', true); return; }
    if (!profile.approved) { await client.auth.signOut(); setMessage('가입 신청을 받았습니다. 관리자의 승인 후 로그인해 주세요.', true); return; }
    const { data: rows, error } = await client.from('repair_records').select('id,data');
    if (error) { await client.auth.signOut(); setMessage('수리 내역을 불러오지 못했습니다. Supabase 설정과 접근 정책을 확인해 주세요.', true); return; }
    enterApp(profile, rows || []);
  }
  document.querySelector('#login-form').addEventListener('submit', async event => {
    event.preventDefault(); if (!client) return setMessage('README 안내에 따라 Supabase 설정을 먼저 완료해 주세요.', true);
    const values = new FormData(event.currentTarget);
    const { data, error } = await client.auth.signInWithPassword({email: values.get('email').trim(), password: values.get('password')});
    if (error) return setMessage(error.message, true);
    await acceptSession(data.user);
  });
  document.querySelector('#signup-form').addEventListener('submit', async event => {
    event.preventDefault(); if (!client) return setMessage('README 안내에 따라 Supabase 설정을 먼저 완료해 주세요.', true);
    const values = new FormData(event.currentTarget);
    const { data, error } = await client.auth.signUp({email: values.get('email').trim(), password: values.get('password'), options:{data:{display_name:values.get('display_name').trim()},emailRedirectTo:`${window.location.origin}${window.location.pathname}`}});
    if (error) return setMessage(error.message, true);
    setMessage(data.session ? '가입 신청을 완료했습니다. 관리자의 승인 후 사용할 수 있습니다.' : '이메일 인증 링크를 확인해 주세요. 인증 후 관리자 승인 절차가 진행됩니다.');
    event.currentTarget.reset();
  });
  document.querySelectorAll('[data-auth-mode]').forEach(button => button.addEventListener('click', () => showMode(button.dataset.authMode)));
  document.querySelector('#logout-button').addEventListener('click', async () => { if (client) await client.auth.signOut(); });
})();

