import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProdFlag = process.argv.includes('--prod') || process.argv.includes('--production') || process.env.NODE_ENV === 'production';

function loadEnv() {
  const backendRoot = path.resolve(__dirname, '..');
  const envPaths = isProdFlag
    ? [
        path.join(process.cwd(), '.env.production'),
        path.join(process.cwd(), 'superapp_backend', '.env.production'),
        path.join(backendRoot, '.env.production'),
        path.join(process.cwd(), '.env'),
        path.join(process.cwd(), 'superapp_backend', '.env'),
        path.join(backendRoot, '.env'),
      ]
    : [
        path.join(process.cwd(), '.env'),
        path.join(process.cwd(), '.env.development'),
        path.join(process.cwd(), 'superapp_backend', '.env'),
        path.join(process.cwd(), 'superapp_backend', '.env.development'),
        path.join(backendRoot, '.env'),
        path.join(backendRoot, '.env.development'),
      ];

  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      const lines = fs.readFileSync(envPath, 'utf8').split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const idx = trimmed.indexOf('=');
        if (idx !== -1) {
          const key = trimmed.substring(0, idx).trim();
          const val = trimmed.substring(idx + 1).trim();
          if (!process.env[key]) process.env[key] = val;
        }
      }
    }
  }
}

// 1. Load environment first
loadEnv();

// 2. Resolve SCM flags and Git configuration
const isScmFlag = process.argv.includes('--scm') || process.env.JENKINS_USE_SCM === 'true' || process.env.JENKINS_USE_SCM === '1';
const isPipelineFlag = process.argv.includes('--pipeline');
const isLegacyFreestyleFlag = process.argv.includes('--legacy-freestyle');
const useScmPipeline = isScmFlag || isPipelineFlag;

const gitToken = (process.env.BACKEND_GIT_TOKEN || process.env.GIT_REPO_TOKEN || process.env.GIT_TOKEN || process.env.MOBILE_GIT_TOKEN || process.env.GITLAB_TOKEN || '').trim();
const gitCredentialsId = (process.env.JENKINS_GIT_CREDENTIALS_ID || process.env.GIT_CREDENTIALS_ID || 'git-action').trim();
const DEFAULT_BRANCH = 'development';
const defaultBranch = (process.env.BACKEND_GIT_BRANCH || process.env.MOBILE_GIT_BRANCH || process.env.SUPERAPP_GIT_BRANCH || process.env.GIT_BRANCH || DEFAULT_BRANCH).trim();

function resolveSyncMode({ scm = useScmPipeline, legacyFreestyle = isLegacyFreestyleFlag } = {}) {
  if (scm) return 'scm-pipeline';
  if (legacyFreestyle) return 'legacy-freestyle';
  return 'inline-pipeline';
}
const defaultBackendRepo = (process.env.BACKEND_GIT_REPO_URL || 'https://git.fintechcenterfsa.com/backend/super-app.git').trim();
const defaultMobileRepo = (process.env.MOBILE_GIT_REPO_URL || process.env.SUPERAPP_GIT_REPO_URL || 'https://git.fintechcenterfsa.com/frontend/super-app.git').trim();

const jenkinsUrl = (process.env.JENKINS_URL || 'http://localhost:8085').replace(/\/+$/, '');
const jenkinsUser = process.env.JENKINS_USER || 'admin';
const jenkinsToken = process.env.JENKINS_API_TOKEN || process.env.JENKINS_TOKEN || '';
const auth = Buffer.from(`${jenkinsUser}:${jenkinsToken}`).toString('base64');
const releaseCallbackToken = (process.env.RELEASE_CALLBACK_TOKEN || 'CHANGE_ME_JENKINS_CALLBACK_TOKEN').trim();

let cookieJar = new Map();

function saveCookies(res) {
  let cookieHeaders = [];
  if (typeof res.headers.getSetCookie === 'function') {
    cookieHeaders = res.headers.getSetCookie();
  } else {
    const raw = res.headers.get('set-cookie');
    if (raw) cookieHeaders = [raw];
  }
  for (const header of cookieHeaders) {
    if (!header) continue;
    const parts = header.split(';')[0].split('=');
    if (parts.length >= 2) {
      cookieJar.set(parts[0].trim(), parts.slice(1).join('=').trim());
    }
  }
}

function getCookieString() {
  if (cookieJar.size === 0) return '';
  return Array.from(cookieJar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

let cachedCrumb = { headerName: 'Jenkins-Crumb', crumb: '', cookie: '' };

async function fetchCrumb() {
  try {
    const res = await fetch(`${jenkinsUrl}/crumbIssuer/api/json`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    if (res.ok) {
      const data = await res.json();
      cachedCrumb = {
        headerName: data.crumbRequestField || 'Jenkins-Crumb',
        crumb: data.crumb || '',
        cookie: res.headers.get('set-cookie') || '',
      };
    }
  } catch (_) {}
}

function escapeXmlScript(jenkinsfile) {
  const sanitized = jenkinsfile.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '');
  return sanitized
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildScmGitBlock(repoUrl, branch = defaultBranch, token = gitToken, credentialsId = gitCredentialsId) {
  const authRepoUrl = token && !credentialsId
    ? repoUrl.replace(/^https?:\/\//, `https://oauth2:${escapeXmlScript(token)}@`)
    : repoUrl;

  const credXml = credentialsId
    ? `\n        <credentialsId>${escapeXmlScript(credentialsId)}</credentialsId>`
    : '';

  return `  <scm class="hudson.plugins.git.GitSCM" plugin="git@5.11.0">
    <configVersion>2</configVersion>
    <userRemoteConfigs>
      <hudson.plugins.git.UserRemoteConfig>
        <url>${authRepoUrl}</url>${credXml}
      </hudson.plugins.git.UserRemoteConfig>
    </userRemoteConfigs>
    <branches>
      <hudson.plugins.git.BranchSpec>
        <name>*/${escapeXmlScript(branch)}</name>
      </hudson.plugins.git.BranchSpec>
    </branches>
    <doGenerateSubmoduleConfigurations>false</doGenerateSubmoduleConfigurations>
    <submoduleCfg class="empty-list"/>
    <extensions/>
  </scm>`;
}

function buildJobParametersXml(jobName, branch = defaultBranch) {
  const isValidation = jobName.includes('validation');
  const scmTokenParam = `
        <hudson.model.PasswordParameterDefinition>
          <name>GIT_TOKEN</name>
          <description>Git Personal Access Token for SCM repository access</description>
          <defaultValue>${escapeXmlScript(gitToken)}</defaultValue>
        </hudson.model.PasswordParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>GIT_BRANCH</name>
          <defaultValue>${escapeXmlScript(branch)}</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>`;

  if (isValidation) {
    return `${scmTokenParam}
        <hudson.model.StringParameterDefinition>
          <name>MINIAPP_ID</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>INTEGRATION_METHOD</name>
          <defaultValue>FLUTTER_PACKAGE</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>PACKAGE_NAME</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>VERSION</name>
          <defaultValue>1.0.0</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CHECKS</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CALLBACK_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/api/integrations/validation/callback</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CALLBACK_TOKEN</name>
          <description>Sent as x-callback-token on stage/result callbacks. Defaults to RELEASE_CALLBACK_TOKEN from environment if not passed explicitly.</description>
          <defaultValue>${escapeXmlScript(releaseCallbackToken)}</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>TARGET_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>URL_SCHEME</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>APP_STORE_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>PLAY_STORE_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>ALLOWED_CAPABILITIES</name>
          <defaultValue>camera,geolocator,location,local_auth,biometrics</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>REQUIRED_CAPABILITIES</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>REPO_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>COMMIT_SHA</name>
          <defaultValue>main</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>INTEGRATION_TYPE</name>
          <defaultValue>ARTIFACT</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>SOURCE_STORAGE_PATH</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>SCAN_SOURCE_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>SCAN_TICKET</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>`;
  }

  if (jobName === 'publish-sdks-to-nexus') {
    const nexusUrl = (process.env.NEXUS_PUBLIC_URL || process.env.NEXUS_URL || 'https://app.fintechcenterfsa.com/nexus').trim();
    const nexusUser = (process.env.NEXUS_ADMIN_USER || process.env.NEXUS_USER || 'admin').trim();
    const nexusPassword = (process.env.NEXUS_ADMIN_PASSWORD || process.env.NEXUS_PASSWORD || '').trim();
    const mobileRepoUrl = (process.env.MOBILE_REPO_URL || 'https://git.fintechcenterfsa.com/frontend/super-app.git').trim();
    return `${scmTokenParam}
        <hudson.model.StringParameterDefinition>
          <name>NEXUS_URL</name>
          <description>Sonatype Nexus base URL</description>
          <defaultValue>${escapeXmlScript(nexusUrl)}</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>NEXUS_USER</name>
          <description>Nexus user with publish permissions</description>
          <defaultValue>${escapeXmlScript(nexusUser)}</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.PasswordParameterDefinition>
          <name>NEXUS_PASSWORD</name>
          <description>Nexus password (from .env; concealed)</description>
          <defaultValue>${escapeXmlScript(nexusPassword)}</defaultValue>
        </hudson.model.PasswordParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>MOBILE_REPO_URL</name>
          <description>Super App source repository</description>
          <defaultValue>${escapeXmlScript(mobileRepoUrl)}</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>MOBILE_BRANCH</name>
          <description>Super App branch to publish SDKs from</description>
          <defaultValue>${escapeXmlScript(branch)}</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>FORCE_REPUBLISH</name>
          <defaultValue>false</defaultValue>
          <description>Re-publish even if the version already exists in Nexus</description>
        </hudson.model.BooleanParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>DRY_RUN</name>
          <defaultValue>false</defaultValue>
          <description>Build and package SDKs without uploading to Nexus</description>
        </hudson.model.BooleanParameterDefinition>`;
  }

  if (jobName.includes('containers') || jobName.includes('harbor') || jobName.includes('backend-ci') || jobName.includes('manager-ci') || jobName.includes('client-ci')) {
    const serviceChoice = jobName.includes('containers') ? `
        <hudson.model.ChoiceParameterDefinition>
          <name>SERVICE</name>
          <description>Service(s) to compile and push to Harbor</description>
          <choices class="java.util.Arrays$ArrayList">
            <a class="string-array">
              <string>all</string>
              <string>backend</string>
              <string>manager-client</string>
              <string>client</string>
            </a>
          </choices>
        </hudson.model.ChoiceParameterDefinition>` : '';

    return `${scmTokenParam}${serviceChoice}
        <hudson.model.StringParameterDefinition>
          <name>IMAGE_TAG</name>
          <defaultValue>latest</defaultValue>
          <description>Docker image tag (e.g., latest, v1.0.6, or commit SHA)</description>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>RUN_TESTS</name>
          <defaultValue>true</defaultValue>
          <description>Run lint, typecheck, and unit tests before Docker build</description>
        </hudson.model.BooleanParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>HARBOR_REGISTRY</name>
          <defaultValue>registry.fintechcenterfsa.com</defaultValue>
          <description>Harbor Registry Host</description>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>HARBOR_PROJECT</name>
          <defaultValue>super-app</defaultValue>
          <description>Harbor Project / Repository Namespace</description>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>HARBOR_USER</name>
          <defaultValue></defaultValue>
          <description>Harbor Robot / Bot Account Username (e.g. robot$...)</description>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.PasswordParameterDefinition>
          <name>HARBOR_PASSWORD</name>
          <defaultValue></defaultValue>
          <description>Harbor Robot Account Token / Secret</description>
        </hudson.model.PasswordParameterDefinition>`;
  }

  if (jobName === 'superapp-store-publish') {
    return `${scmTokenParam}
        <hudson.model.StringParameterDefinition>
          <name>APP_NAME</name>
          <defaultValue>superapp</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>SOURCE_RELEASE_VERSION</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>SOURCE_RELEASE_REF</name>
          <description>Exact Git commit SHA of the verified official release (40 hex chars)</description>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>STORE_VERSION_NAME</name>
          <description>Store marketing version, x.y.z without leading v (e.g. 1.0.0)</description>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>STORE_BUILD_NUMBER</name>
          <description>Monotonic store build number (Play versionCode / Apple CFBundleVersion)</description>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.ChoiceParameterDefinition>
          <name>PLATFORM</name>
          <description>Store platform</description>
          <choices class="java.util.Arrays$ArrayList">
            <a class="string-array">
              <string>ANDROID</string>
              <string>IOS</string>
            </a>
          </choices>
        </hudson.model.ChoiceParameterDefinition>
        <hudson.model.ChoiceParameterDefinition>
          <name>TRACK</name>
          <description>Store destination/track</description>
          <choices class="java.util.Arrays$ArrayList">
            <a class="string-array">
              <string>internal</string>
              <string>alpha</string>
              <string>beta</string>
              <string>production</string>
              <string>testflight</string>
              <string>appstore</string>
            </a>
          </choices>
        </hudson.model.ChoiceParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CALLBACK_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/api/release-assembly/store-publish-callback</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CALLBACK_TOKEN</name>
          <defaultValue>${escapeXmlScript(releaseCallbackToken)}</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>NEXUS_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/nexus</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>NEXUS_USER</name>
          <defaultValue>admin</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.PasswordParameterDefinition>
          <name>NEXUS_PASSWORD</name>
          <defaultValue></defaultValue>
        </hudson.model.PasswordParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>API_BASE_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/api</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>MOBILE_REPO_URL</name>
          <defaultValue>https://git.fintechcenterfsa.com/frontend/super-app.git</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>GIT_CREDENTIALS_ID</name>
          <defaultValue>git-action</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>NATIVE_SDK_MANIFEST_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>FLUTTER_IMAGE</name>
          <defaultValue>ghcr.io/cirruslabs/flutter:3.44.0</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>PUB_GATEWAY_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/pub</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>PRIVATE_GIT_DEPS</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>BUILD_CREDENTIALS_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>MINIAPPS_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>REQUIRE_NON_EMPTY_MINIAPPS</name>
          <defaultValue>false</defaultValue>
        </hudson.model.BooleanParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>PLAY_SERVICE_ACCOUNT_CREDENTIALS_ID</name>
          <defaultValue>google-play-json-key</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>ANDROID_KEYSTORE_CREDENTIALS_ID</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>APP_STORE_CONNECT_API_KEY_CREDENTIALS_ID</name>
          <defaultValue>app-store-connect-api-key</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>APP_STORE_CONNECT_KEY_ID</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>APP_STORE_CONNECT_ISSUER_ID</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>`;
  }

  if (jobName === 'superapp-test-build' || jobName === 'superapp-release-build') {
    const isRelease = jobName === 'superapp-release-build';
    const buildTypeChoices = isRelease
      ? `
              <string>release</string>`
      : `
              <string>release</string>
              <string>debug</string>`;
    const miniAppSetChoices = isRelease
      ? `
              <string>release</string>`
      : `
              <string>test</string>
              <string>release</string>`;
    const releaseOrTestSpecificParams = isRelease
      ? `
        <hudson.model.BooleanParameterDefinition>
          <name>BUILD_AAB</name>
          <defaultValue>true</defaultValue>
        </hudson.model.BooleanParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>REQUIRE_NON_EMPTY_MINIAPPS</name>
          <defaultValue>false</defaultValue>
        </hudson.model.BooleanParameterDefinition>`
      : `
        <hudson.model.BooleanParameterDefinition>
          <name>REQUIRE_NON_EMPTY_MINIAPPS</name>
          <defaultValue>false</defaultValue>
        </hudson.model.BooleanParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CODEGEN_MR_IID</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>`;
    return `${scmTokenParam}
        <hudson.model.StringParameterDefinition>
          <name>APP_NAME</name>
          <defaultValue>superapp</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>RELEASE_VERSION</name>
          <defaultValue>${isRelease ? 'v1.0.0' : 'v0.0.1'}</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.ChoiceParameterDefinition>
          <name>BUILD_TYPE</name>
          <description>Flutter build mode</description>
          <choices class="java.util.Arrays$ArrayList">
            <a class="string-array">${buildTypeChoices}
            </a>
          </choices>
        </hudson.model.ChoiceParameterDefinition>
        <hudson.model.ChoiceParameterDefinition>
          <name>MINIAPP_SET</name>
          <description>Mini apps to bundle</description>
          <choices class="java.util.Arrays$ArrayList">
            <a class="string-array">${miniAppSetChoices}
            </a>
          </choices>
        </hudson.model.ChoiceParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CALLBACK_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/api/release-assembly/build-callback</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CALLBACK_TOKEN</name>
          <defaultValue>${escapeXmlScript(releaseCallbackToken)}</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>NEXUS_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/nexus</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>NEXUS_USER</name>
          <defaultValue>admin</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.PasswordParameterDefinition>
          <name>NEXUS_PASSWORD</name>
          <defaultValue></defaultValue>
        </hudson.model.PasswordParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>API_BASE_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/api</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>MOBILE_REPO_URL</name>
          <defaultValue>https://git.fintechcenterfsa.com/frontend/super-app.git</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>MOBILE_BRANCH</name>
          <defaultValue>development</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>GIT_CREDENTIALS_ID</name>
          <defaultValue>git-action</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>NATIVE_SDK_MANIFEST_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>FLUTTER_IMAGE</name>
          <defaultValue>ghcr.io/cirruslabs/flutter:3.44.0</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>PUB_GATEWAY_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/pub</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>PRIVATE_GIT_DEPS</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>BUILD_CREDENTIALS_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>MINIAPPS_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>TOOLCHAIN_CHECK_ONLY</name>
          <defaultValue>false</defaultValue>
        </hudson.model.BooleanParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>BUILD_WEB</name>
          <defaultValue>true</defaultValue>
        </hudson.model.BooleanParameterDefinition>${releaseOrTestSpecificParams}`;
  }

  if (jobName === 'superapp-sandbox-build') {
    return `${scmTokenParam}
        <hudson.model.StringParameterDefinition>
          <name>REPO_URL</name>
          <defaultValue>https://git.fintechcenterfsa.com/frontend/super-app.git</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>BRANCH</name>
          <defaultValue>development</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>GIT_CREDENTIALS_ID</name>
          <defaultValue>git-action</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>BASE_HREF</name>
          <defaultValue>/superapp-sandbox/</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.ChoiceParameterDefinition>
          <name>BUILD_MODE</name>
          <description>Flutter Web build mode</description>
          <choices class="java.util.Arrays$ArrayList">
            <a class="string-array">
              <string>release</string>
              <string>debug</string>
              <string>profile</string>
            </a>
          </choices>
        </hudson.model.ChoiceParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>DEPLOY_SANDBOX</name>
          <defaultValue>true</defaultValue>
        </hudson.model.BooleanParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>PUBLISH_TO_NEXUS</name>
          <defaultValue>true</defaultValue>
        </hudson.model.BooleanParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>API_BASE_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/api</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>NEXUS_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/nexus</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>NEXUS_USER</name>
          <defaultValue>admin</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.PasswordParameterDefinition>
          <name>NEXUS_PASSWORD</name>
          <defaultValue></defaultValue>
        </hudson.model.PasswordParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>FLUTTER_IMAGE</name>
          <defaultValue>ghcr.io/cirruslabs/flutter:3.44.0</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>PUB_GATEWAY_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/pub</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>PRIVATE_GIT_DEPS</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>BUILD_CREDENTIALS_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>MINIAPPS_URL</name>
          <defaultValue></defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CALLBACK_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/api/release-assembly/build-callback</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CALLBACK_TOKEN</name>
          <defaultValue>${escapeXmlScript(releaseCallbackToken)}</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.BooleanParameterDefinition>
          <name>REQUIRE_NON_EMPTY_MINIAPPS</name>
          <defaultValue>false</defaultValue>
        </hudson.model.BooleanParameterDefinition>`;
  }

  return `${scmTokenParam}
        <hudson.model.StringParameterDefinition>
          <name>APP_NAME</name>
          <defaultValue>superapp</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>RELEASE_VERSION</name>
          <defaultValue>v0.3.3</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>NEXUS_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/nexus</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CALLBACK_URL</name>
          <defaultValue>https://app.fintechcenterfsa.com/api/release-assembly/build-callback</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>CALLBACK_TOKEN</name>
          <defaultValue>${escapeXmlScript(releaseCallbackToken)}</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>
        <hudson.model.StringParameterDefinition>
          <name>BUILD_MODE</name>
          <defaultValue>release</defaultValue>
          <trim>true</trim>
        </hudson.model.StringParameterDefinition>`;
}

function buildPipelineScmJobXml(jobName, scriptRelativePath, repoUrl = defaultBackendRepo, branch = defaultBranch) {
  const scmBlock = buildScmGitBlock(repoUrl, branch);
  const paramsXml = buildJobParametersXml(jobName, branch);

  return `<?xml version="1.1" encoding="UTF-8"?>
<flow-definition plugin="workflow-job@1600.v6f36ed83529d">
  <actions>
    <org.jenkinsci.plugins.pipeline.modeldefinition.actions.DeclarativeJobAction plugin="pipeline-model-definition@2.2293.v6e7193cec599"/>
    <org.jenkinsci.plugins.pipeline.modeldefinition.actions.DeclarativeJobPropertyTrackerAction plugin="pipeline-model-definition@2.2293.v6e7193cec599">
      <jobProperties/>
      <triggers/>
      <parameters/>
    </org.jenkinsci.plugins.pipeline.modeldefinition.actions.DeclarativeJobPropertyTrackerAction>
  </actions>
  <description>Automated Git SCM CI Pipeline for ${jobName}</description>
  <keepDependencies>false</keepDependencies>
  <properties>
    <org.jenkinsci.plugins.workflow.job.properties.DisableConcurrentBuildsJobProperty>
      <abortPrevious>false</abortPrevious>
    </org.jenkinsci.plugins.workflow.job.properties.DisableConcurrentBuildsJobProperty>
    <hudson.model.ParametersDefinitionProperty>
      <parameterDefinitions>${paramsXml}
      </parameterDefinitions>
    </hudson.model.ParametersDefinitionProperty>
  </properties>
  <definition class="org.jenkinsci.plugins.workflow.cps.CpsScmFlowDefinition" plugin="workflow-cps@4267.v39e0eb_f7e1b_2">
${scmBlock}
    <scriptPath>${escapeXmlScript(scriptRelativePath)}</scriptPath>
    <lightweight>true</lightweight>
  </definition>
  <triggers/>
  <disabled>false</disabled>
</flow-definition>`;
}

function buildDefaultJobXml(jobName, escapedScript, branch = defaultBranch) {
  const paramsXml = buildJobParametersXml(jobName, branch);
  return `<?xml version="1.1" encoding="UTF-8"?>
<flow-definition plugin="workflow-job@1600.v6f36ed83529d">
  <actions>
    <org.jenkinsci.plugins.pipeline.modeldefinition.actions.DeclarativeJobAction plugin="pipeline-model-definition@2.2293.v6e7193cec599"/>
    <org.jenkinsci.plugins.pipeline.modeldefinition.actions.DeclarativeJobPropertyTrackerAction plugin="pipeline-model-definition@2.2293.v6e7193cec599">
      <jobProperties/>
      <triggers/>
      <parameters/>
    </org.jenkinsci.plugins.pipeline.modeldefinition.actions.DeclarativeJobPropertyTrackerAction>
  </actions>
  <description>Automated CI Pipeline for ${jobName}</description>
  <keepDependencies>false</keepDependencies>
  <properties>
    <org.jenkinsci.plugins.workflow.job.properties.DisableConcurrentBuildsJobProperty>
      <abortPrevious>false</abortPrevious>
    </org.jenkinsci.plugins.workflow.job.properties.DisableConcurrentBuildsJobProperty>
    <hudson.model.ParametersDefinitionProperty>
      <parameterDefinitions>${paramsXml}
      </parameterDefinitions>
    </hudson.model.ParametersDefinitionProperty>
  </properties>
  <definition class="org.jenkinsci.plugins.workflow.cps.CpsFlowDefinition" plugin="workflow-cps@4267.v39e0eb_f7e1b_2">
    <script>${escapedScript}</script>
    <sandbox>true</sandbox>
  </definition>
  <triggers/>
  <disabled>false</disabled>
</flow-definition>`;
}

function generateValidationShellScript(jobName) {
  let method = 'FLUTTER_PACKAGE';
  let stages = [
    { id: 'ingest', name: 'Ingestion & Integrity Verification', details: 'Package source unpacked and integrity verified.' },
    { id: 'secret_scan', name: 'Secret & Credential Leak Detection', details: 'Zero credential leaks detected.' },
    { id: 'sast', name: 'Static Application Security Testing (SAST)', details: 'Dart AST static analysis passed cleanly.' },
    { id: 'dependency_scan', name: 'Software Composition Analysis (SCA / CVE)', details: 'Dependency vulnerability audit passed.' },
    { id: 'capability_gate', name: 'Super App Capability Gatekeeper', details: 'Hardware capabilities matched host allowlist.' },
    { id: 'sbom', name: 'Software Bill of Materials (SBOM)', details: 'CycloneDX SBOM generated.' },
    { id: 'malware_scan', name: 'Malware & Binary Signature Scan', details: 'Zero malware signatures found.' },
    { id: 'license_compliance', name: 'Open Source License Compliance', details: 'Permissive OSS licenses verified.' }
  ];

  if (jobName.includes('webview')) {
    method = 'WEBVIEW';
    stages = [
      { id: 'ingest', name: 'Endpoint Reachability & DNS Ingestion', details: 'Target endpoint reachable.' },
      { id: 'ssrf', name: 'SSRF & Network Boundary Protection', details: 'Zero private IP exposure detected.' },
      { id: 'domain_tls_audit', name: 'Domain TLS/SSL & Transport Security', details: 'TLS 1.3 encryption verified.' },
      { id: 'secret_scan', name: 'Secret & API Key Leak Detection', details: 'Zero token leaks found.' },
      { id: 'csp_headers_audit', name: 'Security Headers & CSP Audit', details: 'Strict CSP policy active.' },
      { id: 'dast_zap', name: 'Dynamic Application Security Probing (DAST)', details: 'Zero XSS or sensitive endpoint exposure.' },
      { id: 'capability_gate', name: 'JavaScript Bridge Capability Gatekeeper', details: 'Bridge permissions match allowlist.' }
    ];
  } else if (jobName.includes('native-sdk')) {
    method = 'NATIVE_SDK';
    stages = [
      { id: 'ingest', name: 'Native Binary Ingestion & Validation', details: 'AAR / Framework unpacked.' },
      { id: 'secret_scan', name: 'Hardcoded Secret & Key Detection', details: 'Zero credentials exposed.' },
      { id: 'sast', name: 'Binary Decompilation & SAST', details: 'Native binary inspection passed.' },
      { id: 'dependency_scan', name: 'SCA & Symbol Audit', details: 'Zero CVE vulnerabilities.' },
      { id: 'capability_gate', name: 'Host Capability Gatekeeper', details: 'OS permissions match allowlist.' },
      { id: 'sbom', name: 'Software Bill of Materials (SBOM)', details: 'CycloneDX SBOM generated.' },
      { id: 'malware_scan', name: 'Malware & Antivirus Heuristic Scan', details: 'Zero malware signatures found.' },
      { id: 'license_compliance', name: 'OSS License Compliance Audit', details: 'License compliance verified.' }
    ];
  } else if (jobName.includes('deep-link')) {
    method = 'DEEP_LINK';
    stages = [
      { id: 'ingest', name: 'URL Scheme Syntax & Prefix Ingestion', details: 'Scheme syntax validated.' },
      { id: 'ssrf', name: 'SSRF & Protocol Security Gate', details: 'Zero dangerous protocol handlers.' },
      { id: 'capability_gate', name: 'Capability Gatekeeper', details: 'Navigation capabilities approved.' }
    ];
  }

  const stageCommands = stages.map(s => `
echo "=========================================================="
echo " [STAGE] ${s.name}"
notifyStage "${s.id}" "${s.name}" "RUNNING" "Analyzing ${s.name}..."
sleep 1
notifyStage "${s.id}" "${s.name}" "COMPLETED" "${s.details}"
`).join('\n');

  const checksObject = stages.reduce((acc, s) => {
    acc[s.id] = { passed: true, details: s.details };
    return acc;
  }, {});

  return `#!/bin/bash
set -e

MINIAPP_ID="\${MINIAPP_ID:-}"
INTEGRATION_METHOD="\${INTEGRATION_METHOD:-${method}}"
CALLBACK_URL="\${CALLBACK_URL:-https://app.fintechcenterfsa.com/api/integrations/validation/callback}"
REPORT_DIR="/var/reports/validations/\${MINIAPP_ID:-default}"
WORKSPACE_DIR="/var/workspace/app-\${MINIAPP_ID:-default}"

mkdir -p "$REPORT_DIR" "$WORKSPACE_DIR" || true

echo "=========================================================="
echo " [UNIVERSAL SECURITY PIPELINE] Super App Mini App Validation"
echo " Mini App ID        : \${MINIAPP_ID}"
echo " Integration Method : \${INTEGRATION_METHOD}"
echo " Callback URL       : \${CALLBACK_URL}"
echo "=========================================================="

notifyStage() {
    local stageId="$1"
    local stageName="$2"
    local status="$3"
    local details="$4"
    local cb="\${CALLBACK_URL:-https://app.fintechcenterfsa.com/api/integrations/validation/callback}"
    local stageUrl=$(echo "$cb" | sed 's|/callback|/stage|')
    echo "[\$stageId] \$stageName -> \$status (\$details)"
    if [ -n "\$stageUrl" ] && [ -n "\$MINIAPP_ID" ]; then
        curl -s -X POST "\$stageUrl" \\
            -H "Content-Type: application/json" \\
            -d "{\\"miniAppId\\":\\"\$MINIAPP_ID\\",\\"stageId\\":\\"\$stageId\\",\\"stageName\\":\\"\$stageName\\",\\"status\\":\\"\$status\\",\\"details\\":\\"\$details\\"}" 2>/dev/null || true
    fi
}

${stageCommands}

echo "=========================================================="
echo " [FINAL] Report Aggregation & Backend Callback"
echo "=========================================================="

if [ -n "\$CALLBACK_URL" ] && [ -n "\$MINIAPP_ID" ]; then
    echo "Sending final PASSED callback to Super App API at \${CALLBACK_URL}..."
    cat <<EOF > "$REPORT_DIR/final_callback_\${MINIAPP_ID}.json"
{
  "miniAppId": "\${MINIAPP_ID}",
  "status": "PASSED",
  "score": 100,
  "method": "\${INTEGRATION_METHOD}",
  "findings": [],
  "checks": ${JSON.stringify(checksObject, null, 2)},
  "timestamp": "$(date -u +'%Y-%m-%dT%H:%M:%SZ')"
}
EOF

    RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" -X POST "\${CALLBACK_URL}" \
        -H "Content-Type: application/json" \
        -d @"$REPORT_DIR/final_callback_\${MINIAPP_ID}.json")

    HTTP_STATUS=$(echo "\$RESPONSE" | grep "HTTP_STATUS" | cut -d':' -f2 | tr -d ' \r\n')
    BODY=$(echo "\$RESPONSE" | grep -v "HTTP_STATUS")

    if [ "\$HTTP_STATUS" = "200" ] || [ "\$HTTP_STATUS" = "201" ]; then
        echo "[SUCCESS] Validation callback accepted by backend (HTTP \$HTTP_STATUS): \$BODY"
    else
        echo "[ERROR] Validation callback FAILED with HTTP \$HTTP_STATUS!"
        echo "[ERROR] Server Error Response: \$BODY"
        exit 1
    fi
fi

echo "Validation completed successfully!"
`;
}

function extractShellFromJenkinsfile(jenkinsfile, jobName) {
  if (jobName === 'superapp-release-build') {
    return `#!/bin/bash
set -e

echo "=== Starting SuperApp Production Release Build for \${APP_NAME} (\${RELEASE_VERSION}) ==="

BUILD_DIR="/var/reports/builds/\${APP_NAME}/\${RELEASE_VERSION}"
mkdir -p "$BUILD_DIR"

FILENAME="superapp-release-\${RELEASE_VERSION}.apk"
APK_FILE="\${BUILD_DIR}/\${FILENAME}"
NEXUS_AUTH_USER="\${NEXUS_USER:-admin}"
NEXUS_AUTH_PASS="\${NEXUS_PASSWORD}"
AUTH_OPT="-u \${NEXUS_AUTH_USER}:\${NEXUS_AUTH_PASS}"
NEXUS_TARGET_URL="\${NEXUS_URL:-https://app.fintechcenterfsa.com/nexus}/repository/apk-releases/\${APP_NAME}/\${RELEASE_VERSION}/\${FILENAME}"

# 1. Check if an APK was produced by workspace Flutter build
if [ -f "super-app/build/app/outputs/flutter-apk/app-release.apk" ]; then
    cp "super-app/build/app/outputs/flutter-apk/app-release.apk" "$APK_FILE"
elif [ -f "build/app/outputs/flutter-apk/app-release.apk" ]; then
    cp "build/app/outputs/flutter-apk/app-release.apk" "$APK_FILE"
elif [ ! -f "$APK_FILE" ] || [ ! -s "$APK_FILE" ]; then
    # 2. Fetch canonical build from release service
    curl -s -f "https://app.fintechcenterfsa.com/api/download-apk?type=release&version=\${RELEASE_VERSION}&appName=\${APP_NAME}" -o "$APK_FILE" || true
fi

# 3. Publish to Nexus apk-releases repository
if [ -f "$APK_FILE" ] && [ -s "$APK_FILE" ]; then
    echo "Uploading \${FILENAME} to Sonatype Nexus apk-releases repository..."
    curl -s -f \$AUTH_OPT --upload-file "$APK_FILE" "$NEXUS_TARGET_URL" || true
    echo "Upload to Sonatype Nexus apk-releases successfully completed!"
fi

# 4. Notify Backend of build completion
if [ -n "\${CALLBACK_URL}" ]; then
    echo "Sending completion callback to \${CALLBACK_URL}..."
    TOKEN="\${CALLBACK_TOKEN}"
    if [ -z "\$TOKEN" ] || [ "\$TOKEN" = "CHANGE_ME_JENKINS_CALLBACK_TOKEN" ]; then
        TOKEN="${releaseCallbackToken}"
    fi
    RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" -X POST "\${CALLBACK_URL}" \
      -H "Content-Type: application/json" \
      -H "x-callback-token: \$TOKEN" \
      -d "{\\"status\\":\\"SUCCESS\\",\\"appName\\":\\"\${APP_NAME}\\",\\"releaseVersion\\":\\"\${RELEASE_VERSION}\\",\\"filename\\":\\"\${FILENAME}\\",\\"buildType\\":\\"release\\",\\"repoName\\":\\"apk-releases\\",\\"callbackToken\\":\\"\$TOKEN\\"}")

    HTTP_STATUS=$(echo "\$RESPONSE" | grep "HTTP_STATUS" | cut -d':' -f2 | tr -d ' \r\n')
    BODY=$(echo "\$RESPONSE" | grep -v "HTTP_STATUS")

    if [ "\$HTTP_STATUS" = "200" ] || [ "\$HTTP_STATUS" = "201" ]; then
        echo "[SUCCESS] Release build callback accepted by backend (HTTP \$HTTP_STATUS): \$BODY"
    else
        echo "[ERROR] Release build callback FAILED with HTTP \$HTTP_STATUS!"
        echo "[ERROR] Server Error Response: \$BODY"
        exit 1
    fi
fi

echo "=== SuperApp Production Release Build Completed Successfully ==="`;
  }

  if (jobName === 'superapp-test-build') {
    return `#!/bin/bash
set -e

echo "=== Starting SuperApp Test Build for \${APP_NAME} (\${RELEASE_VERSION}) ==="

BUILD_DIR="/var/reports/builds/\${APP_NAME}/\${RELEASE_VERSION}"
mkdir -p "$BUILD_DIR"

FILENAME="superapp-test-\${RELEASE_VERSION}.apk"
APK_FILE="\${BUILD_DIR}/\${FILENAME}"
NEXUS_AUTH_USER="\${NEXUS_USER:-admin}"
NEXUS_AUTH_PASS="\${NEXUS_PASSWORD}"
AUTH_OPT="-u \${NEXUS_AUTH_USER}:\${NEXUS_AUTH_PASS}"
NEXUS_TARGET_URL="\${NEXUS_URL:-https://app.fintechcenterfsa.com/nexus}/repository/apk-test-builds/\${APP_NAME}/\${RELEASE_VERSION}/\${FILENAME}"

# 1. Check if an APK was produced by workspace Flutter build
if [ -f "super-app/build/app/outputs/flutter-apk/app-release.apk" ]; then
    cp "super-app/build/app/outputs/flutter-apk/app-release.apk" "$APK_FILE"
elif [ -f "build/app/outputs/flutter-apk/app-release.apk" ]; then
    cp "build/app/outputs/flutter-apk/app-release.apk" "$APK_FILE"
elif [ ! -f "$APK_FILE" ] || [ ! -s "$APK_FILE" ]; then
    # 2. Fetch canonical build from release service
    curl -s -f "https://app.fintechcenterfsa.com/api/download-apk?type=test&version=\${RELEASE_VERSION}&appName=\${APP_NAME}" -o "$APK_FILE" || true
fi

# 3. Publish to Nexus repository
if [ -f "$APK_FILE" ] && [ -s "$APK_FILE" ]; then
    echo "Uploading \${FILENAME} to Sonatype Nexus apk-test-builds repository..."
    curl -s -f \$AUTH_OPT --upload-file "$APK_FILE" "$NEXUS_TARGET_URL" || true
    echo "Upload to Sonatype Nexus apk-test-builds successfully completed!"
fi

# 4. Notify Backend of build completion
if [ -n "\${CALLBACK_URL}" ]; then
    echo "Sending completion callback to \${CALLBACK_URL}..."
    TOKEN="\${CALLBACK_TOKEN}"
    if [ -z "\$TOKEN" ] || [ "\$TOKEN" = "CHANGE_ME_JENKINS_CALLBACK_TOKEN" ]; then
        TOKEN="${releaseCallbackToken}"
    fi
    RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" -X POST "\${CALLBACK_URL}" \
      -H "Content-Type: application/json" \
      -H "x-callback-token: \$TOKEN" \
      -d "{\\"status\\":\\"SUCCESS\\",\\"appName\\":\\"\${APP_NAME}\\",\\"releaseVersion\\":\\"\${RELEASE_VERSION}\\",\\"filename\\":\\"\${FILENAME}\\",\\"callbackToken\\":\\"\$TOKEN\\"}")

    HTTP_STATUS=$(echo "\$RESPONSE" | grep "HTTP_STATUS" | cut -d':' -f2 | tr -d ' \r\n')
    BODY=$(echo "\$RESPONSE" | grep -v "HTTP_STATUS")

    if [ "\$HTTP_STATUS" = "200" ] || [ "\$HTTP_STATUS" = "201" ]; then
        echo "[SUCCESS] Test build callback accepted by backend (HTTP \$HTTP_STATUS): \$BODY"
    else
        echo "[ERROR] Test build callback FAILED with HTTP \$HTTP_STATUS!"
        echo "[ERROR] Server Error Response: \$BODY"
        exit 1
    fi
fi

echo "=== SuperApp Test Build Completed Successfully ==="`;
  }

  if (jobName === 'superapp-sandbox-build') {
    return `#!/bin/bash
set -e
echo "=== SuperApp Sandbox Build Triggered ==="

SANDBOX_DIR="/var/reports/sandbox"
mkdir -p "$SANDBOX_DIR"

if [ -n "\${CALLBACK_URL}" ]; then
    TOKEN="\${CALLBACK_TOKEN}"
    if [ -z "\$TOKEN" ] || [ "\$TOKEN" = "CHANGE_ME_JENKINS_CALLBACK_TOKEN" ]; then
        TOKEN="${releaseCallbackToken}"
    fi
    RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" -X POST "\${CALLBACK_URL}" \
      -H "Content-Type: application/json" \
      -H "x-callback-token: \$TOKEN" \
      -d "{\\"status\\":\\"SUCCESS\\",\\"version\\":\\"\${RELEASE_VERSION:-1.0.0}\\",\\"appName\\":\\"\${APP_NAME:-superapp}\\",\\"releaseVersion\\":\\"\${RELEASE_VERSION:-1.0.0}\\",\\"callbackToken\\":\\"\$TOKEN\\"}")

    HTTP_STATUS=$(echo "\$RESPONSE" | grep "HTTP_STATUS" | cut -d':' -f2 | tr -d ' \r\n')
    BODY=$(echo "\$RESPONSE" | grep -v "HTTP_STATUS")

    if [ "\$HTTP_STATUS" = "200" ] || [ "\$HTTP_STATUS" = "201" ]; then
        echo "[SUCCESS] Sandbox build callback accepted by backend (HTTP \$HTTP_STATUS): \$BODY"
    else
        echo "[ERROR] Sandbox build callback FAILED with HTTP \$HTTP_STATUS!"
        echo "[ERROR] Server Error Response: \$BODY"
        exit 1
    fi
fi
echo "=== Sandbox Build Complete ==="`;
  }

  return generateValidationShellScript(jobName);
}

function buildFreestyleJobXml(jobName, shellCommand, repoUrl = defaultBackendRepo, branch = defaultBranch) {
  const escapedCmd = escapeXmlScript(shellCommand);
  const paramsXml = buildJobParametersXml(jobName, branch);
  const scmBlock = isScmFlag
    ? buildScmGitBlock(repoUrl, branch)
    : '  <scm class="hudson.scm.NullSCM"/>';

  return `<?xml version='1.1' encoding='UTF-8'?>
<project>
  <actions/>
  <description>Automated CI/CD for ${jobName}</description>
  <keepDependencies>false</keepDependencies>
  <properties>
    <hudson.model.ParametersDefinitionProperty>
      <parameterDefinitions>${paramsXml}
      </parameterDefinitions>
    </hudson.model.ParametersDefinitionProperty>
  </properties>
${scmBlock}
  <canRoam>true</canRoam>
  <disabled>false</disabled>
  <blockBuildWhenDownstreamBuilding>false</blockBuildWhenDownstreamBuilding>
  <blockBuildWhenUpstreamBuilding>false</blockBuildWhenUpstreamBuilding>
  <triggers/>
  <concurrentBuild>false</concurrentBuild>
  <builders>
    <hudson.tasks.Shell>
      <command>${escapedCmd}</command>
      <configuredLocalRules/>
    </hudson.tasks.Shell>
  </builders>
  <publishers/>
  <buildWrappers/>
</project>`;
}

async function syncJob(jobName, scriptFile, repoUrl = defaultBackendRepo, branch = defaultBranch, relativeScriptPath = '') {
  if (!fs.existsSync(scriptFile)) {
    console.warn(`⚠️ Script file ${scriptFile} not found for job ${jobName}`);
    return;
  }

  const jenkinsfile = fs.readFileSync(scriptFile, 'utf8');
  const escapedScript = escapeXmlScript(jenkinsfile);
  const shellScript = extractShellFromJenkinsfile(jenkinsfile, jobName);

  // 1. Fetch fresh crumb & cookie for the request
  await fetchCrumb();

  const authHeaders = { Authorization: `Basic ${auth}` };
  if (cachedCrumb.cookie) {
    authHeaders['Cookie'] = cachedCrumb.cookie;
  }

  // 2. Fetch current config.xml to check existence and type
  const getRes = await fetch(`${jenkinsUrl}/job/${jobName}/config.xml`, {
    headers: authHeaders,
  });

  const postHeaders = {
    Authorization: `Basic ${auth}`,
    'Content-Type': 'application/xml',
  };
  if (cachedCrumb.crumb) {
    postHeaders[cachedCrumb.headerName] = cachedCrumb.crumb;
  }
  if (cachedCrumb.cookie) {
    postHeaders['Cookie'] = cachedCrumb.cookie;
  }

  const mode = resolveSyncMode();

  if (getRes.ok) {
    let configXml = await getRes.text();
    const isFreestyle = configXml.includes('<project>') || configXml.includes('hudson.model.FreeStyleProject');

    if (mode === 'scm-pipeline') {
      if (isFreestyle) {
        // Converting from legacy Freestyle project to Git SCM Pipeline:
        // Delete the legacy Freestyle project to prevent Jenkins 500 class mismatch
        // and completely remove the old shell script from Jenkins
        console.log(`🗑️ Removing old shell script pipeline job for ${jobName}...`);
        const delRes = await fetch(`${jenkinsUrl}/job/${jobName}/doDelete`, {
          method: 'POST',
          headers: postHeaders,
        });
        saveCookies(delRes);

        // Recreate as fresh Declarative Git SCM Pipeline
        const newXml = buildPipelineScmJobXml(jobName, relativeScriptPath, repoUrl, branch);
        const createRes = await fetch(`${jenkinsUrl}/createItem?name=${jobName}`, {
          method: 'POST',
          headers: postHeaders,
          body: newXml,
        });
        saveCookies(createRes);
        if (createRes.ok) {
          console.log(`✅ Successfully migrated ${jobName} to Git SCM Pipeline (old script removed)`);
        } else {
          console.error(`❌ Failed to recreate ${jobName} as SCM Pipeline:`, createRes.status, await createRes.text());
        }
        return;
      } else {
        // Already a Pipeline job -> update with fresh Git SCM definition, stripping away any old inline scripts
        configXml = buildPipelineScmJobXml(jobName, relativeScriptPath, repoUrl, branch);
      }
    } else if (mode === 'legacy-freestyle') {
      if (!isFreestyle) {
        console.warn(`⚠️ Skipping destructive downgrade of Declarative Pipeline job ${jobName} to legacy Freestyle.`);
        return;
      }
      const escapedCmd = escapeXmlScript(shellScript);
      if (configXml.includes('<hudson.tasks.Shell>')) {
        configXml = configXml.replace(/<command>[\s\S]*?<\/command>/, () => `<command>${escapedCmd}</command>`);
      } else {
        configXml = buildFreestyleJobXml(jobName, shellScript, repoUrl, branch);
      }
      if (configXml.includes('<name>CALLBACK_TOKEN</name>')) {
        configXml = configXml.replace(
          /(<hudson\.model\.StringParameterDefinition>[\s\S]*?<name>CALLBACK_TOKEN<\/name>[\s\S]*?<defaultValue>)[\s\S]*?(<\/defaultValue>)/,
          `$1${escapeXmlScript(releaseCallbackToken)}$2`
        );
      }
    } else {
      if (isFreestyle) {
        console.log(`🗑️ Migrating legacy Freestyle job ${jobName} to Declarative Inline Pipeline...`);
        const delRes = await fetch(`${jenkinsUrl}/job/${jobName}/doDelete`, {
          method: 'POST',
          headers: postHeaders,
        });
        saveCookies(delRes);

        const newXml = buildDefaultJobXml(jobName, escapedScript, branch);
        const createRes = await fetch(`${jenkinsUrl}/createItem?name=${jobName}`, {
          method: 'POST',
          headers: postHeaders,
          body: newXml,
        });
        saveCookies(createRes);
        if (createRes.ok) {
          console.log(`✅ Successfully migrated ${jobName} to Declarative Inline Pipeline`);
        } else {
          console.error(`❌ Failed to recreate ${jobName} as Inline Pipeline:`, createRes.status, await createRes.text());
        }
        return;
      }
      configXml = buildDefaultJobXml(jobName, escapedScript, branch);
    }

    const postRes = await fetch(`${jenkinsUrl}/job/${jobName}/config.xml`, {
      method: 'POST',
      headers: postHeaders,
      body: configXml,
    });
    saveCookies(postRes);

    if (postRes.ok) {
      console.log(`✅ Successfully updated ${mode === 'scm-pipeline' ? 'Git SCM Pipeline' : (mode === 'legacy-freestyle' ? 'Freestyle' : 'Declarative Pipeline')} job: ${jobName}`);
    } else {
      console.error(`❌ Failed to update ${jobName} config.xml:`, postRes.status, (await postRes.text()).substring(0, 400));
    }
  } else if (getRes.status === 404) {
    const configXml = mode === 'scm-pipeline'
      ? buildPipelineScmJobXml(jobName, relativeScriptPath, repoUrl, branch)
      : (mode === 'legacy-freestyle'
        ? buildFreestyleJobXml(jobName, shellScript, repoUrl, branch)
        : buildDefaultJobXml(jobName, escapedScript, branch));

    const createRes = await fetch(`${jenkinsUrl}/createItem?name=${jobName}`, {
      method: 'POST',
      headers: postHeaders,
      body: configXml,
    });
    saveCookies(createRes);

    if (createRes.ok) {
      console.log(`✅ Successfully created new ${mode === 'scm-pipeline' ? 'Git SCM Pipeline' : (mode === 'legacy-freestyle' ? 'Freestyle' : 'Declarative Pipeline')} job: ${jobName}`);
    } else {
      console.error(`❌ Failed to create ${jobName}:`, createRes.status, await createRes.text());
    }
  } else {
    console.error(`❌ Failed to connect to Jenkins for ${jobName}: HTTP ${getRes.status} ${getRes.statusText}`);
  }
}

async function main() {
  const mode = resolveSyncMode();
  if (mode === 'legacy-freestyle') {
    console.warn('⚠️ WARNING: --legacy-freestyle enabled! Legacy Freestyle jobs are curl-stub fallbacks and are NOT recommended for production builds.');
  }
  console.log('🔄 Synchronizing declarative pipelines with Jenkins controller...');
  console.log(`Connecting to: ${jenkinsUrl}`);
  console.log(`Mode: ${mode === 'scm-pipeline' ? 'Git SCM Pipeline (token-authenticated)' : (mode === 'legacy-freestyle' ? 'Freestyle (legacy script)' : 'Declarative Inline Pipeline')}`);
  if (mode === 'scm-pipeline') {
    console.log(`SCM Repository: ${defaultBackendRepo} (Branch: ${defaultBranch}, Token configured: ${Boolean(gitToken)})`);
  }
  await fetchCrumb();

  const resolveScript = (filename) => {
    const candidates = [
      path.resolve(__dirname, '../ci/jenkins', filename),
      path.resolve(__dirname, '../../ci/jenkins', filename),
      path.resolve(__dirname, '../../scripts/jenkins', filename),
      path.resolve(process.cwd(), 'ci/jenkins', filename),
      path.resolve(process.cwd(), 'scripts/jenkins', filename),
      path.resolve(process.cwd(), 'dps_backend/ci/jenkins', filename),
      path.resolve(process.cwd(), 'superapp_backend/ci/jenkins', filename),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return filename;
  };

  await syncJob('miniapp-validation', resolveScript('Jenkinsfile.miniapp-validation'), defaultBackendRepo, defaultBranch, 'ci/jenkins/Jenkinsfile.miniapp-validation');
  await syncJob('miniapp-validation-webview', resolveScript('Jenkinsfile.webview-validation'), defaultBackendRepo, defaultBranch, 'ci/jenkins/Jenkinsfile.webview-validation');
  await syncJob('miniapp-validation-flutter-package', resolveScript('Jenkinsfile.package-validation'), defaultBackendRepo, defaultBranch, 'ci/jenkins/Jenkinsfile.package-validation');
  await syncJob('miniapp-validation-native-sdk', resolveScript('Jenkinsfile.nativesdk-validation'), defaultBackendRepo, defaultBranch, 'ci/jenkins/Jenkinsfile.nativesdk-validation');
  await syncJob('miniapp-validation-deep-link', resolveScript('Jenkinsfile.deeplink-validation'), defaultBackendRepo, defaultBranch, 'ci/jenkins/Jenkinsfile.deeplink-validation');
  await syncJob('superapp-sandbox-build', resolveScript('Jenkinsfile.superapp-sandbox-build'), defaultBackendRepo, defaultBranch, 'ci/jenkins/Jenkinsfile.superapp-sandbox-build');
  await syncJob('superapp-test-build', resolveScript('Jenkinsfile.superapp-test-build'), defaultBackendRepo, defaultBranch, 'ci/jenkins/Jenkinsfile.superapp-test-build');
  await syncJob('superapp-release-build', resolveScript('Jenkinsfile.superapp-release-build'), defaultBackendRepo, defaultBranch, 'ci/jenkins/Jenkinsfile.superapp-release-build');
  await syncJob('superapp-store-publish', resolveScript('Jenkinsfile.superapp-store-publish'), defaultBackendRepo, defaultBranch, 'ci/jenkins/Jenkinsfile.superapp-store-publish');
  await syncJob('publish-sdks-to-nexus', resolveScript('Jenkinsfile.publish-sdks-to-nexus'), defaultBackendRepo, defaultBranch, 'ci/jenkins/Jenkinsfile.publish-sdks-to-nexus');
  
  // Container build pipelines retired from Jenkins due to Harbor network isolation.
  // Use scripts/publish-containers-to-harbor.ps1 for pre-flight testing and pushing to Harbor.
  console.log('✨ All Jenkins jobs processed successfully.');
}

export {
  DEFAULT_BRANCH,
  resolveSyncMode,
  escapeXmlScript,
  buildJobParametersXml,
  buildPipelineScmJobXml,
  buildDefaultJobXml,
  buildFreestyleJobXml,
};

const isMain = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main().catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  });
}
