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
import { SystemBehaviorSection } from '../general/system-behavior-section'
import { parseBalanceAlertMonitors } from '../integrations/balance-alert-api'
import { BalanceAlertSettingsSection } from '../integrations/balance-alert-settings-section'
import { EmailSettingsSection } from '../integrations/email-settings-section'
import { MediaStorageSettingsSection } from '../integrations/media-storage-settings-section'
import { ModelBreakerSettingsSection } from '../integrations/model-breaker-settings-section'
import { MonitoringSettingsSection } from '../integrations/monitoring-settings-section'
import { TaskErrorAlertSettingsSection } from '../integrations/task-error-alert-settings-section'
import { parseTaskSubmitGuardMode } from '../integrations/task-submit-guard-mode'
import { TaskSubmitGuardSettingsSection } from '../integrations/task-submit-guard-settings-section'
import { WorkerSettingsSection } from '../integrations/worker-settings-section'
import { XPixelSettingsSection } from '../integrations/x-pixel-settings-section'
import { LogSettingsSection } from '../maintenance/log-settings-section'
import { PerformanceSection } from '../maintenance/performance-section'
import { UpdateCheckerSection } from '../maintenance/update-checker-section'
import type { OperationsSettings } from '../types'
import { createSectionRegistry } from '../utils/section-registry'

const OPERATIONS_SECTIONS = [
  {
    id: 'behavior',
    titleKey: 'System Behavior',
    build: (settings: OperationsSettings) => (
      <SystemBehaviorSection
        defaultValues={{
          DefaultCollapseSidebar: settings.DefaultCollapseSidebar,
          DemoSiteEnabled: settings.DemoSiteEnabled,
          SelfUseModeEnabled: settings.SelfUseModeEnabled,
        }}
      />
    ),
  },
  {
    id: 'alerts',
    titleKey: 'Monitoring & Alerts',
    build: (settings: OperationsSettings) => (
      <MonitoringSettingsSection
        defaultValues={{
          QuotaRemindThreshold: settings.QuotaRemindThreshold,
          'perf_metrics_setting.enabled':
            settings['perf_metrics_setting.enabled'] ?? true,
          'perf_metrics_setting.flush_interval':
            settings['perf_metrics_setting.flush_interval'] ?? 5,
          'perf_metrics_setting.bucket_time':
            settings['perf_metrics_setting.bucket_time'] ?? 'hour',
          'perf_metrics_setting.retention_days':
            settings['perf_metrics_setting.retention_days'] ?? 0,
        }}
      />
    ),
  },
  {
    id: 'balance-alert',
    titleKey: 'Upstream balance alerts',
    build: (settings: OperationsSettings) => (
      <BalanceAlertSettingsSection
        defaultValues={{
          enabled: settings['balance_alert_setting.enabled'] ?? false,
          feishu_webhook_url:
            settings['balance_alert_setting.feishu_webhook_url'] ?? '',
          feishu_sign_secret: '',
          interval_minutes:
            settings['balance_alert_setting.interval_minutes'] || 10,
          // Older saves only have repeat_hours.
          repeat_minutes:
            settings['balance_alert_setting.repeat_minutes'] ||
            (settings['balance_alert_setting.repeat_hours'] || 6) * 60,
          report_enabled:
            settings['balance_alert_setting.report_enabled'] ?? false,
          report_minutes: settings['balance_alert_setting.report_minutes'] ?? 0,
          payment_notice_enabled:
            settings['balance_alert_setting.payment_notice_enabled'] ?? true,
          monitors: parseBalanceAlertMonitors(
            settings['balance_alert_setting.monitors']
          ),
        }}
      />
    ),
  },
  {
    id: 'task-error-alert',
    titleKey: 'Task error alerts',
    build: (settings: OperationsSettings) => (
      <TaskErrorAlertSettingsSection
        defaultValues={{
          enabled: settings['task_error_alert_setting.enabled'] ?? false,
          merge_minutes:
            settings['task_error_alert_setting.merge_minutes'] || 10,
          user_summary_enabled:
            settings['task_error_alert_setting.user_summary_enabled'] ?? true,
          summary_minutes:
            settings['task_error_alert_setting.summary_minutes'] || 60,
          hourly_stats_enabled:
            settings['task_error_alert_setting.hourly_stats_enabled'] ?? true,
        }}
      />
    ),
  },
  {
    id: 'model-breaker',
    titleKey: 'Model auto pause',
    build: (settings: OperationsSettings) => (
      <ModelBreakerSettingsSection
        defaultValues={{
          enabled: settings['model_breaker_setting.enabled'] ?? true,
          request_failure_threshold:
            settings['model_breaker_setting.request_failure_threshold'] || 6,
          min_span_minutes:
            settings['model_breaker_setting.min_span_minutes'] ?? 3,
          retest_minutes:
            settings['model_breaker_setting.retest_minutes'] || 30,
          min_users: settings['model_breaker_setting.min_users'] ?? 0,
          notify_enabled:
            settings['model_breaker_setting.notify_enabled'] ?? true,
        }}
      />
    ),
  },
  {
    id: 'task-submit-guard',
    titleKey: 'Upstream busy guard',
    build: (settings: OperationsSettings) => (
      <TaskSubmitGuardSettingsSection
        defaultValues={{
          mode: parseTaskSubmitGuardMode(
            settings['task_submit_guard_setting.mode']
          ),
          max_pending: settings['task_submit_guard_setting.max_pending'] || 10,
          retry_after_seconds:
            settings['task_submit_guard_setting.retry_after_seconds'] || 120,
          alert_enabled:
            settings['task_submit_guard_setting.alert_enabled'] ?? true,
          alert_minutes:
            settings['task_submit_guard_setting.alert_minutes'] || 10,
          reconcile_enabled:
            settings['task_submit_guard_setting.reconcile_enabled'] ?? true,
          refund_watch_enabled:
            settings['task_submit_guard_setting.refund_watch_enabled'] ?? false,
        }}
      />
    ),
  },
  {
    id: 'email',
    titleKey: 'SMTP Email',
    build: (settings: OperationsSettings) => (
      <EmailSettingsSection
        defaultValues={{
          SMTPServer: settings.SMTPServer,
          SMTPPort: settings.SMTPPort,
          SMTPAccount: settings.SMTPAccount,
          SMTPFrom: settings.SMTPFrom,
          SMTPToken: settings.SMTPToken,
          SMTPSSLEnabled: settings.SMTPSSLEnabled,
          SMTPStartTLSEnabled: settings.SMTPStartTLSEnabled,
          SMTPInsecureSkipVerify: settings.SMTPInsecureSkipVerify,
          SMTPForceAuthLogin: settings.SMTPForceAuthLogin,
        }}
      />
    ),
  },
  {
    id: 'worker',
    titleKey: 'Worker Proxy',
    build: (settings: OperationsSettings) => (
      <WorkerSettingsSection
        defaultValues={{
          WorkerUrl: settings.WorkerUrl,
          WorkerValidKey: settings.WorkerValidKey,
          WorkerAllowHttpImageRequestEnabled:
            settings.WorkerAllowHttpImageRequestEnabled,
        }}
      />
    ),
  },
  {
    id: 'media-storage',
    titleKey: 'Media storage',
    build: (settings: OperationsSettings) => (
      <MediaStorageSettingsSection
        defaultValues={{
          enabled: settings['media_storage.enabled'] ?? false,
          overseas_endpoint: settings['media_storage.overseas_endpoint'] ?? '',
          overseas_region: settings['media_storage.overseas_region'] ?? 'auto',
          overseas_bucket: settings['media_storage.overseas_bucket'] ?? '',
          overseas_access_key_id:
            settings['media_storage.overseas_access_key_id'] ?? '',
          overseas_access_secret:
            settings['media_storage.overseas_access_secret'] ?? '',
          overseas_virtual_host:
            settings['media_storage.overseas_virtual_host'] ?? false,
          overseas_public_url:
            settings['media_storage.overseas_public_url'] ?? '',
          overseas_upload_limit_mbps:
            settings['media_storage.overseas_upload_limit_mbps'] ?? 16,
          mainland_enabled: settings['media_storage.mainland_enabled'] ?? false,
          mainland_endpoint: settings['media_storage.mainland_endpoint'] ?? '',
          mainland_region: settings['media_storage.mainland_region'] ?? '',
          mainland_bucket: settings['media_storage.mainland_bucket'] ?? '',
          mainland_access_key_id:
            settings['media_storage.mainland_access_key_id'] ?? '',
          mainland_access_secret:
            settings['media_storage.mainland_access_secret'] ?? '',
          mainland_virtual_host:
            settings['media_storage.mainland_virtual_host'] ?? false,
          mainland_public_url:
            settings['media_storage.mainland_public_url'] ?? '',
          mainland_countries:
            settings['media_storage.mainland_countries'] ?? 'CN',
          object_prefix: settings['media_storage.object_prefix'] ?? 'videos',
          retention_days: settings['media_storage.retention_days'] ?? 0,
          video_watermark: settings['media_storage.video_watermark'] ?? true,
          video_watermark_admin_only:
            settings['media_storage.video_watermark_admin_only'] ?? true,
        }}
      />
    ),
  },
  {
    id: 'x-pixel',
    titleKey: 'X conversion tracking',
    build: (settings: OperationsSettings) => (
      <XPixelSettingsSection
        defaultValues={{
          XPixelToken: settings.XPixelToken,
          XPixelSignupEventId: settings.XPixelSignupEventId,
          XPixelPurchaseEventId: settings.XPixelPurchaseEventId,
        }}
      />
    ),
  },
  {
    id: 'logs',
    titleKey: 'Log Maintenance',
    build: (settings: OperationsSettings) => (
      <LogSettingsSection
        defaultValues={{
          LogConsumeEnabled: Boolean(settings.LogConsumeEnabled),
          'log_setting.user_export_enabled':
            settings['log_setting.user_export_enabled'] ?? true,
          'log_setting.max_range_days':
            settings['log_setting.max_range_days'] ?? 365,
        }}
      />
    ),
  },
  {
    id: 'performance',
    titleKey: 'Performance',
    build: (settings: OperationsSettings) => (
      <PerformanceSection
        defaultValues={{
          'performance_setting.disk_cache_enabled':
            settings['performance_setting.disk_cache_enabled'] ?? false,
          'performance_setting.disk_cache_threshold_mb':
            settings['performance_setting.disk_cache_threshold_mb'] ?? 10,
          'performance_setting.disk_cache_max_size_mb':
            settings['performance_setting.disk_cache_max_size_mb'] ?? 1024,
          'performance_setting.disk_cache_path':
            settings['performance_setting.disk_cache_path'] ?? '',
          'performance_setting.monitor_enabled':
            settings['performance_setting.monitor_enabled'] ?? false,
          'performance_setting.monitor_cpu_threshold':
            settings['performance_setting.monitor_cpu_threshold'] ?? 90,
          'performance_setting.monitor_memory_threshold':
            settings['performance_setting.monitor_memory_threshold'] ?? 90,
          'performance_setting.monitor_disk_threshold':
            settings['performance_setting.monitor_disk_threshold'] ?? 95,
        }}
      />
    ),
  },
  {
    id: 'update-checker',
    titleKey: 'System maintenance',
    build: (
      _settings: OperationsSettings,
      currentVersion?: string | null,
      startTime?: number | null
    ) => (
      <UpdateCheckerSection
        currentVersion={currentVersion}
        startTime={startTime}
      />
    ),
  },
] as const

export type OperationsSectionId = (typeof OPERATIONS_SECTIONS)[number]['id']

const operationsRegistry = createSectionRegistry<
  OperationsSectionId,
  OperationsSettings,
  [string | null | undefined, number | null | undefined]
>({
  sections: OPERATIONS_SECTIONS,
  defaultSection: 'behavior',
  basePath: '/system-settings/operations',
  urlStyle: 'path',
})

export const OPERATIONS_SECTION_IDS = operationsRegistry.sectionIds
export const OPERATIONS_DEFAULT_SECTION = operationsRegistry.defaultSection
export const getOperationsSectionNavItems =
  operationsRegistry.getSectionNavItems
export const getOperationsSectionContent = operationsRegistry.getSectionContent
export const getOperationsSectionMeta = operationsRegistry.getSectionMeta
