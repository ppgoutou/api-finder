/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { usePrivateStatus } from '@/hooks/use-status'

import { SettingsPage } from '../components/settings-page'
import type { OperationsSettings } from '../types'
import {
  OPERATIONS_DEFAULT_SECTION,
  getOperationsSectionContent,
  getOperationsSectionMeta,
} from './section-registry.tsx'

const defaultOperationsSettings: OperationsSettings = {
  DefaultCollapseSidebar: false,
  DemoSiteEnabled: false,
  SelfUseModeEnabled: false,
  QuotaRemindThreshold: '',
  SMTPServer: '',
  SMTPPort: '',
  SMTPAccount: '',
  SMTPFrom: '',
  SMTPToken: '',
  SMTPSSLEnabled: false,
  SMTPStartTLSEnabled: false,
  SMTPInsecureSkipVerify: false,
  SMTPForceAuthLogin: false,
  WorkerUrl: '',
  WorkerValidKey: '',
  WorkerAllowHttpImageRequestEnabled: false,
  XPixelToken: '',
  XPixelSignupEventId: '',
  XPixelPurchaseEventId: '',
  LogConsumeEnabled: false,
  'log_setting.user_export_enabled': true,
  'log_setting.max_range_days': 365,
  'performance_setting.disk_cache_enabled': false,
  'performance_setting.disk_cache_threshold_mb': 10,
  'performance_setting.disk_cache_max_size_mb': 1024,
  'performance_setting.disk_cache_path': '',
  'performance_setting.monitor_enabled': false,
  'performance_setting.monitor_cpu_threshold': 90,
  'performance_setting.monitor_memory_threshold': 90,
  'performance_setting.monitor_disk_threshold': 95,
  'perf_metrics_setting.enabled': true,
  'perf_metrics_setting.flush_interval': 5,
  'perf_metrics_setting.bucket_time': 'hour',
  'perf_metrics_setting.retention_days': 0,
  'balance_alert_setting.enabled': false,
  'balance_alert_setting.feishu_webhook_url': '',
  'balance_alert_setting.feishu_sign_secret': '',
  'balance_alert_setting.interval_minutes': 10,
  'balance_alert_setting.repeat_hours': 6,
  'balance_alert_setting.repeat_minutes': 0,
  'balance_alert_setting.report_enabled': false,
  'balance_alert_setting.report_minutes': 0,
  'balance_alert_setting.payment_notice_enabled': true,
  'balance_alert_setting.monitors': '[]',
  'task_error_alert_setting.enabled': false,
  'task_error_alert_setting.merge_minutes': 10,
  'task_error_alert_setting.user_summary_enabled': true,
  'task_error_alert_setting.summary_minutes': 60,
  'task_error_alert_setting.hourly_stats_enabled': true,
  'model_breaker_setting.enabled': true,
  'model_breaker_setting.request_failure_threshold': 6,
  'model_breaker_setting.min_span_minutes': 3,
  'model_breaker_setting.retest_minutes': 30,
  'model_breaker_setting.min_users': 0,
  'model_breaker_setting.notify_enabled': true,
  'task_submit_guard_setting.mode': 'observe',
  'task_submit_guard_setting.max_pending': 10,
  'task_submit_guard_setting.retry_after_seconds': 120,
  'task_submit_guard_setting.alert_enabled': true,
  'task_submit_guard_setting.alert_minutes': 10,
  'task_submit_guard_setting.reconcile_enabled': true,
  'task_submit_guard_setting.refund_watch_enabled': false,
  'media_storage.enabled': false,
  'media_storage.overseas_endpoint': '',
  'media_storage.overseas_region': 'auto',
  'media_storage.overseas_bucket': '',
  'media_storage.overseas_access_key_id': '',
  'media_storage.overseas_access_secret': '',
  'media_storage.overseas_virtual_host': false,
  'media_storage.overseas_public_url': '',
  'media_storage.overseas_upload_limit_mbps': 16,
  'media_storage.mainland_enabled': false,
  'media_storage.mainland_endpoint': '',
  'media_storage.mainland_region': '',
  'media_storage.mainland_bucket': '',
  'media_storage.mainland_access_key_id': '',
  'media_storage.mainland_access_secret': '',
  'media_storage.mainland_virtual_host': false,
  'media_storage.mainland_public_url': '',
  'media_storage.mainland_countries': 'CN',
  'media_storage.object_prefix': 'videos',
  'media_storage.retention_days': 0,
  'media_storage.video_watermark': true,
  'media_storage.video_watermark_admin_only': true,
}

export function OperationsSettings() {
  const { privateStatus } = usePrivateStatus()

  return (
    <SettingsPage
      routePath='/_authenticated/system-settings/operations/$section'
      defaultSettings={defaultOperationsSettings}
      defaultSection={OPERATIONS_DEFAULT_SECTION}
      getSectionContent={getOperationsSectionContent}
      getSectionMeta={getOperationsSectionMeta}
      extraArgs={[
        privateStatus?.version as string | undefined,
        privateStatus?.start_time as number | null | undefined,
      ]}
      loadingMessage='Loading maintenance settings...'
    />
  )
}
