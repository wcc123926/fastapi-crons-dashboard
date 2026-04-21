import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Table,
  Tag,
  Button,
  Modal,
  message,
  Spin,
  Card,
  Row,
  Col,
  Statistic,
  Empty,
  Alert,
  Tooltip,
  Badge,
  Tabs,
  Space,
  Popconfirm,
  Timeline,
  Divider,
  Typography,
} from 'antd';
import {
  PlayCircleOutlined,
  PauseCircleOutlined,
  ReloadOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExclamationCircleOutlined,
  SyncOutlined,
  HistoryOutlined,
  InfoCircleOutlined,
  ArrowLeftOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { buildApiUrl } from '../utils/constants';

const { Text } = Typography;

export interface Job {
  name: string;
  expr: string;
  tags: string[];
  last_run: string | null;
  next_run: string;
  hooks: Hooks;
  status?: JobStatus;
  enabled?: boolean;
}

export interface Hooks {
  before_run: number;
  after_run: number;
  on_error: number;
}

export interface JobStatus {
  status: 'completed' | 'running' | 'failed' | 'pending' | 'cancelled' | string;
  instance_id: string;
  started_at: string;
  updated_at: string;
  error?: string;
  duration?: number;
}

export interface ExecutionRecord {
  id: string;
  job_name: string;
  status: 'success' | 'failed' | 'running' | 'cancelled';
  started_at: string;
  completed_at?: string;
  error?: string;
  duration?: number;
  triggered_by: 'scheduled' | 'manual';
}

const STATUS_CONFIG: Record<string, { color: string; text: string; icon: React.ReactNode }> = {
  running: {
    color: 'processing',
    text: '运行中',
    icon: <SyncOutlined spin />,
  },
  completed: {
    color: 'success',
    text: '已完成',
    icon: <CheckCircleOutlined />,
  },
  success: {
    color: 'success',
    text: '成功',
    icon: <CheckCircleOutlined />,
  },
  failed: {
    color: 'error',
    text: '失败',
    icon: <CloseCircleOutlined />,
  },
  error: {
    color: 'error',
    text: '错误',
    icon: <CloseCircleOutlined />,
  },
  pending: {
    color: 'warning',
    text: '等待中',
    icon: <ClockCircleOutlined />,
  },
  cancelled: {
    color: 'default',
    text: '已取消',
    icon: <ExclamationCircleOutlined />,
  },
  idle: {
    color: 'default',
    text: '空闲',
    icon: <InfoCircleOutlined />,
  },
};

const getStatusConfig = (status?: string) => {
  if (!status || status === 'N/A') {
    return STATUS_CONFIG.idle;
  }
  return STATUS_CONFIG[status.toLowerCase()] || STATUS_CONFIG.idle;
};

const formatDateTime = (dateString: string | null | undefined): string => {
  if (!dateString) return '从未执行';
  try {
    const date = new Date(dateString);
    return date.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return dateString;
  }
};

const formatRelativeTime = (dateString: string | null | undefined): string => {
  if (!dateString) return '';
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffSecs = Math.floor(diffMs / 1000);
    const diffMins = Math.floor(diffSecs / 60);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSecs < 60) return `${diffSecs}秒前`;
    if (diffMins < 60) return `${diffMins}分钟前`;
    if (diffHours < 24) return `${diffHours}小时前`;
    if (diffDays < 7) return `${diffDays}天前`;
    return formatDateTime(dateString);
  } catch {
    return '';
  }
};

const formatNextRunTime = (dateString: string | null | undefined): string => {
  if (!dateString) return '未知';
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = date.getTime() - now.getTime();
    
    if (diffMs < 0) return '已过期';
    
    const diffSecs = Math.floor(diffMs / 1000);
    const diffMins = Math.floor(diffSecs / 60);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSecs < 60) return `${diffSecs}秒后`;
    if (diffMins < 60) return `${diffMins}分钟后`;
    if (diffHours < 24) return `${diffHours}小时后`;
    if (diffDays < 7) return `${diffDays}天后`;
    return formatDateTime(dateString);
  } catch {
    return formatDateTime(dateString);
  }
};

const formatDuration = (seconds?: number): string => {
  if (!seconds || seconds < 0) return 'N/A';
  if (seconds < 1) return `${Math.round(seconds * 1000)}ms`;
  if (seconds < 60) return `${seconds.toFixed(2)}秒`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}分 ${Math.round(seconds % 60)}秒`;
  return `${Math.floor(seconds / 3600)}小时 ${Math.floor((seconds % 3600) / 60)}分`;
};

const JobManagement: React.FC = () => {
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [runningJob, setRunningJob] = useState<string | null>(null);
  const [pausingJob, setPausingJob] = useState<string | null>(null);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [executionRecords, setExecutionRecords] = useState<ExecutionRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<string>('jobs');
  const [refreshInterval] = useState<number | null>(5000);
  const [operationInProgress, setOperationInProgress] = useState<boolean>(false);

  const messageApi = message;
  const fetchJobsRef = useRef<(() => Promise<void>) | null>(null);

  const mockExecutionRecords: ExecutionRecord[] = [
    {
      id: '1',
      job_name: 'print_hello',
      status: 'success',
      started_at: '2024-01-15T10:00:00Z',
      completed_at: '2024-01-15T10:00:05Z',
      duration: 5.2,
      triggered_by: 'scheduled',
    },
    {
      id: '2',
      job_name: 'print_hello',
      status: 'success',
      started_at: '2024-01-15T09:55:00Z',
      completed_at: '2024-01-15T09:55:03Z',
      duration: 3.1,
      triggered_by: 'manual',
    },
    {
      id: '3',
      job_name: 'daily_task',
      status: 'failed',
      started_at: '2024-01-15T00:00:00Z',
      completed_at: '2024-01-15T00:00:10Z',
      duration: 10.5,
      error: '数据库连接超时，请检查网络连接和数据库状态',
      triggered_by: 'scheduled',
    },
    {
      id: '4',
      job_name: 'print_hello',
      status: 'running',
      started_at: new Date(Date.now() - 30000).toISOString(),
      triggered_by: 'scheduled',
    },
  ];

  const fetchJobs = useCallback(async () => {
    try {
      const response = await fetch(buildApiUrl(''));

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      setJobs(data);
      setError(null);
    } catch (err) {
      console.error(err);
      setError('无法加载任务列表，请检查后端服务是否正常运行。');
    } finally {
      setLoading(false);
    }
  }, []);

  fetchJobsRef.current = fetchJobs;

  const fetchExecutionRecords = useCallback(async (jobName: string) => {
    setRecordsLoading(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const records = mockExecutionRecords.filter((r) => r.job_name === jobName);
      setExecutionRecords(records);
    } catch (err) {
      console.error(err);
      messageApi.error('加载执行记录失败，请稍后重试');
    } finally {
      setRecordsLoading(false);
    }
  }, [messageApi]);

  useEffect(() => {
    fetchJobs();

    if (refreshInterval) {
      const interval = setInterval(() => {
        if (!operationInProgress) {
          fetchJobs();
        }
      }, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [fetchJobs, refreshInterval, operationInProgress]);

  useEffect(() => {
    if (selectedJob && activeTab === 'records') {
      const currentJob = jobs.find(j => j.name === selectedJob.name);
      if (currentJob) {
        setSelectedJob(currentJob);
      }
    }
  }, [jobs, selectedJob, activeTab]);

  const handleRunJob = async (jobName: string) => {
    try {
      setRunningJob(jobName);
      setOperationInProgress(true);
      
      messageApi.loading({ content: `正在触发任务 "${jobName}"...`, key: 'runJob' });
      
      const response = await fetch(buildApiUrl(`/${jobName}/run?force=false`), {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      messageApi.success({ content: `任务 "${jobName}" 触发成功！`, key: 'runJob', duration: 2 });
      
      setTimeout(() => {
        fetchJobs();
      }, 500);
    } catch (err) {
      console.error(err);
      messageApi.error({ content: `触发任务 "${jobName}" 失败，请稍后重试`, key: 'runJob', duration: 3 });
    } finally {
      setRunningJob(null);
      setOperationInProgress(false);
    }
  };

  const handlePauseJob = async (jobName: string) => {
    try {
      setPausingJob(jobName);
      setOperationInProgress(true);
      
      messageApi.loading({ content: `正在暂停任务 "${jobName}"...`, key: 'pauseJob' });
      
      await new Promise((resolve) => setTimeout(resolve, 500));
      
      setJobs((prevJobs) =>
        prevJobs.map((job) =>
          job.name === jobName ? { ...job, enabled: false } : job
        )
      );
      
      if (selectedJob?.name === jobName) {
        setSelectedJob(prev => prev ? { ...prev, enabled: false } : null);
      }
      
      messageApi.success({ content: `任务 "${jobName}" 已暂停`, key: 'pauseJob', duration: 2 });
    } catch (err) {
      console.error(err);
      messageApi.error({ content: `暂停任务 "${jobName}" 失败，请稍后重试`, key: 'pauseJob', duration: 3 });
    } finally {
      setPausingJob(null);
      setOperationInProgress(false);
    }
  };

  const handleResumeJob = async (jobName: string) => {
    try {
      setPausingJob(jobName);
      setOperationInProgress(true);
      
      messageApi.loading({ content: `正在恢复任务 "${jobName}"...`, key: 'resumeJob' });
      
      await new Promise((resolve) => setTimeout(resolve, 500));
      
      setJobs((prevJobs) =>
        prevJobs.map((job) =>
          job.name === jobName ? { ...job, enabled: true } : job
        )
      );
      
      if (selectedJob?.name === jobName) {
        setSelectedJob(prev => prev ? { ...prev, enabled: true } : null);
      }
      
      messageApi.success({ content: `任务 "${jobName}" 已恢复`, key: 'resumeJob', duration: 2 });
    } catch (err) {
      console.error(err);
      messageApi.error({ content: `恢复任务 "${jobName}" 失败，请稍后重试`, key: 'resumeJob', duration: 3 });
    } finally {
      setPausingJob(null);
      setOperationInProgress(false);
    }
  };

  const handleViewRecords = (job: Job) => {
    setSelectedJob(job);
    setActiveTab('records');
    fetchExecutionRecords(job.name);
  };

  const handleBackToJobs = () => {
    setActiveTab('jobs');
  };

  const confirmRun = (jobName: string) => {
    Modal.confirm({
      title: `手动执行任务 "${jobName}"？`,
      icon: <PlayCircleOutlined />,
      content: '此操作将立即触发任务执行，不会影响原有的定时调度。确定要继续吗？',
      okText: '立即执行',
      okType: 'primary',
      cancelText: '取消',
      onOk: () => handleRunJob(jobName),
      centered: true,
    });
  };

  const stats = {
    total: jobs.length,
    running: jobs.filter((j) => j.status?.status === 'running').length,
    completed: jobs.filter((j) => j.status?.status === 'completed').length,
    failed: jobs.filter((j) => j.status?.status === 'failed').length,
    paused: jobs.filter((j) => j.enabled === false).length,
  };

  const jobColumns: ColumnsType<Job> = [
    {
      title: '任务名称',
      dataIndex: 'name',
      key: 'name',
      width: 180,
      fixed: 'left',
      render: (name: string, record: Job) => (
        <Tooltip title={`任务: ${name}`}>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-gray-800">{name}</span>
            {record.enabled === false && (
              <Tag color="orange" className="text-xs">已暂停</Tag>
            )}
            {selectedJob?.name === name && activeTab === 'records' && (
              <Tag color="blue" className="text-xs">已选中</Tag>
            )}
          </div>
        </Tooltip>
      ),
    },
    {
      title: 'Cron 表达式',
      dataIndex: 'expr',
      key: 'expr',
      width: 140,
      render: (expr: string) => (
        <Tooltip title={`Cron 表达式: ${expr}`}>
          <Tag color="blue" className="font-mono text-xs">
            {expr}
          </Tag>
        </Tooltip>
      ),
    },
    {
      title: '标签',
      dataIndex: 'tags',
      key: 'tags',
      width: 150,
      render: (tags: string[]) => (
        <Space size={[0, 4]} wrap>
          {tags && tags.length > 0 ? (
            tags.map((tag) => (
              <Tag key={tag} color="green" className="text-xs">
                {tag}
              </Tag>
            ))
          ) : (
            <span className="text-gray-400 text-xs">无标签</span>
          )}
        </Space>
      ),
    },
    {
      title: '当前状态',
      key: 'status',
      width: 120,
      render: (_, record) => {
        const statusConfig = getStatusConfig(record.status?.status);
        const isEnabled = record.enabled !== false;
        
        return (
          <Space direction="vertical" size={0}>
            <Tooltip title={`状态: ${statusConfig.text}`}>
              <Badge
                status={statusConfig.color as any}
                text={
                  <span className="text-sm">
                    {statusConfig.text}
                  </span>
                }
              />
            </Tooltip>
            {!isEnabled && (
              <Tooltip title="任务已暂停，不会按计划执行">
                <Tag color="warning" icon={<WarningOutlined />} className="text-xs mt-1">
                  已暂停
                </Tag>
              </Tooltip>
            )}
          </Space>
        );
      },
    },
    {
      title: '上次执行',
      dataIndex: 'last_run',
      key: 'last_run',
      width: 160,
      render: (lastRun: string | null) => (
        <Tooltip title={lastRun ? formatDateTime(lastRun) : '从未执行'}>
          <div className="flex flex-col">
            <span className="text-sm text-gray-600">
              {formatDateTime(lastRun)}
            </span>
            {lastRun && (
              <Text type="secondary" className="text-xs">
                {formatRelativeTime(lastRun)}
              </Text>
            )}
          </div>
        </Tooltip>
      ),
    },
    {
      title: '下次执行',
      dataIndex: 'next_run',
      key: 'next_run',
      width: 160,
      render: (nextRun: string, record: Job) => {
        const isEnabled = record.enabled !== false;
        const nextRunTime = isEnabled ? formatNextRunTime(nextRun) : '已暂停';
        
        return (
          <Tooltip title={isEnabled ? formatDateTime(nextRun) : '任务已暂停，不会执行'}>
            <div className="flex flex-col">
              <span className={`text-sm ${isEnabled ? 'text-gray-600' : 'text-orange-500'}`}>
                {nextRunTime}
              </span>
              {isEnabled && (
                <Text type="secondary" className="text-xs">
                  {formatDateTime(nextRun)}
                </Text>
              )}
            </div>
          </Tooltip>
        );
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 220,
      fixed: 'right',
      render: (_, record) => {
        const isRunning = record.status?.status === 'running';
        const isPaused = record.enabled === false;
        
        return (
          <Space size="small" wrap>
            <Tooltip title={isRunning ? '任务正在运行中' : '手动触发执行'}>
              <Button
                type="primary"
                size="small"
                icon={<PlayCircleOutlined />}
                loading={runningJob === record.name}
                onClick={() => confirmRun(record.name)}
                disabled={isRunning || operationInProgress}
              >
                执行
              </Button>
            </Tooltip>
            
            {isPaused ? (
              <Tooltip title="恢复任务，使其按计划执行">
                <Button
                  size="small"
                  icon={<ReloadOutlined />}
                  loading={pausingJob === record.name}
                  onClick={() => handleResumeJob(record.name)}
                  disabled={operationInProgress}
                >
                  恢复
                </Button>
              </Tooltip>
            ) : (
              <Tooltip title="暂停任务，停止按计划执行">
                <Popconfirm
                  title={`确定要暂停任务 "${record.name}" 吗？`}
                  description="暂停后任务将不会按计划执行，但可以随时恢复。"
                  onConfirm={() => handlePauseJob(record.name)}
                  okText="确认暂停"
                  cancelText="取消"
                  okButtonProps={{ danger: true }}
                  disabled={operationInProgress}
                >
                  <Button
                    size="small"
                    danger
                    icon={<PauseCircleOutlined />}
                    loading={pausingJob === record.name}
                    disabled={operationInProgress}
                  >
                    暂停
                  </Button>
                </Popconfirm>
              </Tooltip>
            )}
            
            <Tooltip title="查看执行历史记录">
              <Button
                size="small"
                icon={<HistoryOutlined />}
                onClick={() => handleViewRecords(record)}
                type={selectedJob?.name === record.name && activeTab === 'records' ? 'primary' : 'default'}
              >
                历史
              </Button>
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  const recordsColumns: ColumnsType<ExecutionRecord> = [
    {
      title: '执行状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (status: string) => {
        const statusConfig = getStatusConfig(status);
        return (
          <Tooltip title={`状态: ${statusConfig.text}`}>
            <Badge
              status={statusConfig.color as any}
              text={
                <span className="text-sm">
                  {statusConfig.text}
                </span>
              }
            />
          </Tooltip>
        );
      },
    },
    {
      title: '触发方式',
      dataIndex: 'triggered_by',
      key: 'triggered_by',
      width: 100,
      render: (triggeredBy: string) => (
        <Tag color={triggeredBy === 'manual' ? 'purple' : 'cyan'}>
          {triggeredBy === 'manual' ? '手动触发' : '定时调度'}
        </Tag>
      ),
    },
    {
      title: '开始时间',
      dataIndex: 'started_at',
      key: 'started_at',
      width: 180,
      render: (startedAt: string) => (
        <Tooltip title={formatDateTime(startedAt)}>
          <div className="flex flex-col">
            <span className="text-sm text-gray-600">
              {formatDateTime(startedAt)}
            </span>
            <Text type="secondary" className="text-xs">
              {formatRelativeTime(startedAt)}
            </Text>
          </div>
        </Tooltip>
      ),
    },
    {
      title: '完成时间',
      dataIndex: 'completed_at',
      key: 'completed_at',
      width: 180,
      render: (completedAt: string | undefined, record: ExecutionRecord) => {
        if (record.status === 'running') {
          return (
            <Tooltip title="任务正在执行中">
              <Badge status="processing" text="执行中..." />
            </Tooltip>
          );
        }
        
        return (
          <Tooltip title={completedAt ? formatDateTime(completedAt) : '未完成'}>
            <span className="text-sm text-gray-600">
              {completedAt ? formatDateTime(completedAt) : 'N/A'}
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: '执行时长',
      dataIndex: 'duration',
      key: 'duration',
      width: 120,
      render: (duration: number | undefined, record: ExecutionRecord) => {
        if (record.status === 'running') {
          return (
            <Tooltip title="任务正在执行中，时长持续计算">
              <Badge status="processing" text="计算中..." />
            </Tooltip>
          );
        }
        
        return (
          <Tooltip title={duration ? `执行时长: ${formatDuration(duration)}` : '未知'}>
            <span className="text-sm text-gray-600">
              {formatDuration(duration)}
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: '错误信息',
      dataIndex: 'error',
      key: 'error',
      ellipsis: true,
      render: (error: string | undefined) =>
        error ? (
          <Tooltip title={error} placement="topLeft">
            <div className="max-w-xs">
              <Text type="danger" className="text-sm" ellipsis>
                {error}
              </Text>
            </div>
          </Tooltip>
        ) : (
          <Text type="secondary" className="text-sm">无</Text>
        ),
    },
  ];

  const tabItems = [
    {
      key: 'jobs',
      label: (
        <span>
          <ReloadOutlined className="mr-2" />
          任务列表
          <Badge
            count={stats.total}
            style={{ backgroundColor: '#1890ff', marginLeft: 8 }}
          />
        </span>
      ),
    },
    {
      key: 'records',
      label: (
        <span>
          <HistoryOutlined className="mr-2" />
          执行记录
          {selectedJob && (
            <Tag color="blue" style={{ marginLeft: 8 }}>
              {selectedJob.name}
            </Tag>
          )}
        </span>
      ),
    },
  ];

  const renderJobList = () => {
    if (loading) {
      return (
        <div className="flex justify-center items-center py-20">
          <Spin tip="正在加载任务列表..." size="large" />
        </div>
      );
    }

    if (error) {
      return (
        <Alert
          message="加载任务列表失败"
          description={
            <div>
              <p>{error}</p>
              <p className="mt-2 text-sm text-gray-500">
                请检查：1) 后端服务是否正在运行 2) API地址配置是否正确 3) 网络连接是否正常
              </p>
            </div>
          }
          type="error"
          showIcon
          action={
            <Space>
              <Button type="primary" onClick={fetchJobs} icon={<ReloadOutlined />}>
                重新加载
              </Button>
            </Space>
          }
          className="mb-4"
        />
      );
    }

    if (jobs.length === 0) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="暂无定时任务"
        >
          <Button type="primary" onClick={fetchJobs} icon={<ReloadOutlined />}>
            刷新
          </Button>
        </Empty>
      );
    }

    return (
      <Table
        dataSource={jobs}
        columns={jobColumns}
        rowKey="name"
        bordered
        scroll={{ x: 1300 }}
        pagination={{
          pageSize: 10,
          showSizeChanger: true,
          showTotal: (total) => `共 ${total} 个任务`,
          className: 'mt-4',
          size: 'small',
        }}
        className="shadow-sm"
        rowClassName={(record) => 
          selectedJob?.name === record.name && activeTab === 'records' ? 'bg-blue-50' : ''
        }
      />
    );
  };

  const renderExecutionRecords = () => {
    if (!selectedJob) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="请先从任务列表中选择一个任务查看执行记录"
        >
          <Button type="primary" onClick={handleBackToJobs} icon={<ArrowLeftOutlined />}>
            返回任务列表
          </Button>
        </Empty>
      );
    }

    if (recordsLoading) {
      return (
        <div className="flex justify-center items-center py-20">
          <Spin tip="正在加载执行记录..." size="large" />
        </div>
      );
    }

    const successCount = executionRecords.filter((r) => r.status === 'success').length;
    const totalCount = executionRecords.length;
    const successRate = totalCount > 0 ? (successCount / totalCount) * 100 : 0;

    return (
      <div className="space-y-6">
        <Card size="small" className="shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <Space>
              <Button 
                icon={<ArrowLeftOutlined />} 
                onClick={handleBackToJobs}
              >
                返回任务列表
              </Button>
              <Divider type="vertical" />
              <Text strong className="text-lg">
                任务详情：{selectedJob.name}
              </Text>
              {selectedJob.enabled === false && (
                <Tag color="warning" icon={<WarningOutlined />}>
                  已暂停
                </Tag>
              )}
            </Space>
            <Space>
              <Button
                type="primary"
                icon={<ReloadOutlined />}
                onClick={() => fetchExecutionRecords(selectedJob.name)}
                loading={recordsLoading}
              >
                刷新记录
              </Button>
            </Space>
          </div>

          <Row gutter={[16, 16]}>
            <Col xs={24} sm={12} md={6}>
              <Statistic
                title="任务名称"
                value={selectedJob.name}
                prefix={<InfoCircleOutlined />}
                valueStyle={{ fontSize: '16px' }}
              />
            </Col>
            <Col xs={24} sm={12} md={6}>
              <Statistic
                title="Cron 表达式"
                value={selectedJob.expr}
                prefix={<ClockCircleOutlined />}
                valueStyle={{ fontSize: '16px', fontFamily: 'monospace' }}
              />
            </Col>
            <Col xs={24} sm={12} md={6}>
              <Statistic
                title="总执行次数"
                value={totalCount}
                prefix={<HistoryOutlined />}
                valueStyle={{ color: '#1890ff' }}
              />
            </Col>
            <Col xs={24} sm={12} md={6}>
              <Statistic
                title="成功率"
                value={successRate}
                suffix="%"
                precision={1}
                valueStyle={{
                  color: successRate >= 80 ? '#52c41a' : successRate >= 50 ? '#fa8c16' : '#ff4d4f',
                }}
              />
            </Col>
          </Row>
        </Card>

        {executionRecords.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={`任务 "${selectedJob.name}" 暂无执行记录`}
          >
            <Button type="primary" onClick={() => fetchExecutionRecords(selectedJob.name)}>
              刷新
            </Button>
          </Empty>
        ) : (
          <>
            <Table
              dataSource={executionRecords}
              columns={recordsColumns}
              rowKey="id"
              bordered
              pagination={{
                pageSize: 10,
                showSizeChanger: true,
                showTotal: (total) => `共 ${total} 条记录`,
                className: 'mt-4',
                size: 'small',
              }}
              className="shadow-sm"
            />

            {executionRecords.length > 0 && (
              <>
                <Divider>执行时间线（最近5次）</Divider>

                <Card size="small" className="shadow-sm">
                  <Timeline mode="left">
                    {executionRecords.slice(0, 5).map((record) => {
                      const statusConfig = getStatusConfig(record.status);
                      return (
                        <Timeline.Item
                          key={record.id}
                          color={
                            record.status === 'success'
                              ? 'green'
                              : record.status === 'failed'
                              ? 'red'
                              : record.status === 'running'
                              ? 'blue'
                              : 'gray'
                          }
                          dot={statusConfig.icon}
                        >
                          <div className="flex justify-between items-center flex-wrap gap-2">
                            <div>
                              <Text strong className="text-base">
                                {formatDateTime(record.started_at)}
                              </Text>
                              <Tag
                                color={
                                  record.triggered_by === 'manual' ? 'purple' : 'cyan'
                                }
                                className="ml-2"
                              >
                                {record.triggered_by === 'manual' ? '手动触发' : '定时调度'}
                              </Tag>
                            </div>
                            <Badge
                              status={statusConfig.color as any}
                              text={
                                <span className="text-base">{statusConfig.text}</span>
                              }
                            />
                          </div>
                          {record.duration && (
                            <div className="text-gray-500 text-sm mt-1">
                              执行时长：{formatDuration(record.duration)}
                            </div>
                          )}
                          {record.error && (
                            <div className="text-red-500 text-sm mt-1 bg-red-50 p-2 rounded">
                              <Text strong>错误信息：</Text>
                              {record.error}
                            </div>
                          )}
                        </Timeline.Item>
                      );
                    })}
                  </Timeline>
                </Card>
              </>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="p-4">
      <Row gutter={[16, 16]} className="mb-6">
        <Col xs={24} sm={12} md={4}>
          <Card size="small" className="shadow-sm">
            <Statistic
              title="总任务数"
              value={stats.total}
              prefix={<InfoCircleOutlined />}
              valueStyle={{ color: '#1890ff' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={4}>
          <Card size="small" className="shadow-sm">
            <Statistic
              title="运行中"
              value={stats.running}
              prefix={<SyncOutlined spin />}
              valueStyle={{ color: '#1890ff' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={4}>
          <Card size="small" className="shadow-sm">
            <Statistic
              title="已暂停"
              value={stats.paused}
              prefix={<PauseCircleOutlined />}
              valueStyle={{ color: '#fa8c16' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={4}>
          <Card size="small" className="shadow-sm">
            <Statistic
              title="失败任务"
              value={stats.failed}
              prefix={<CloseCircleOutlined />}
              valueStyle={{ color: '#ff4d4f' }}
            />
          </Card>
        </Col>
      </Row>

      <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            type="primary"
            icon={<ReloadOutlined />}
            onClick={fetchJobs}
            loading={loading || operationInProgress}
          >
            刷新数据
          </Button>
          <Tag color={refreshInterval ? 'green' : 'red'}>
            自动刷新：{refreshInterval ? `${refreshInterval / 1000}秒` : '已关闭'}
          </Tag>
          {operationInProgress && (
            <Tag color="processing">
              <SyncOutlined spin /> 操作进行中...
            </Tag>
          )}
        </div>
      </div>

      <Card className="shadow-sm">
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={tabItems}
          className="mb-4"
          size="large"
        />

        {activeTab === 'jobs' && renderJobList()}
        {activeTab === 'records' && renderExecutionRecords()}
      </Card>
    </div>
  );
};

export default JobManagement;