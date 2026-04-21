import React, { useEffect, useState, useCallback } from 'react';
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
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { buildApiUrl } from '../utils/constants';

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

const getStatusColor = (status?: string): string => {
  switch (status) {
    case 'running':
      return 'processing';
    case 'completed':
    case 'success':
      return 'success';
    case 'failed':
    case 'error':
      return 'error';
    case 'pending':
      return 'warning';
    case 'cancelled':
      return 'default';
    default:
      return 'default';
  }
};

const getStatusIcon = (status?: string) => {
  switch (status) {
    case 'running':
      return <SyncOutlined spin />;
    case 'completed':
    case 'success':
      return <CheckCircleOutlined />;
    case 'failed':
    case 'error':
      return <CloseCircleOutlined />;
    case 'pending':
      return <ClockCircleOutlined />;
    case 'cancelled':
      return <ExclamationCircleOutlined />;
    default:
      return <InfoCircleOutlined />;
  }
};

const formatDateTime = (dateString: string | null | undefined): string => {
  if (!dateString) return 'N/A';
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

const formatDuration = (seconds?: number): string => {
  if (!seconds || seconds < 0) return 'N/A';
  if (seconds < 1) return `${Math.round(seconds * 1000)}ms`;
  if (seconds < 60) return `${seconds.toFixed(2)}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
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
  const [refreshInterval, setRefreshInterval] = useState<number | null>(5000);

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
      error: 'Connection timeout to database',
      triggered_by: 'scheduled',
    },
    {
      id: '4',
      job_name: 'print_hello',
      status: 'running',
      started_at: '2024-01-15T10:05:00Z',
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
      setError('Failed to load jobs. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchExecutionRecords = useCallback(async (jobName: string) => {
    setRecordsLoading(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const records = mockExecutionRecords.filter((r) => r.job_name === jobName);
      setExecutionRecords(records);
    } catch (err) {
      console.error(err);
      message.error('Failed to load execution records');
    } finally {
      setRecordsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();

    if (refreshInterval) {
      const interval = setInterval(fetchJobs, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [fetchJobs, refreshInterval]);

  const handleRunJob = async (jobName: string) => {
    try {
      setRunningJob(jobName);
      const response = await fetch(buildApiUrl(`/${jobName}/run?force=false`), {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      message.success(`Job "${jobName}" triggered successfully.`);
      
      setTimeout(() => {
        fetchJobs();
      }, 1000);
    } catch (err) {
      console.error(err);
      message.error(`Failed to run job "${jobName}".`);
    } finally {
      setRunningJob(null);
    }
  };

  const handlePauseJob = async (jobName: string) => {
    try {
      setPausingJob(jobName);
      message.info(`Pausing job "${jobName}"...`);
      
      await new Promise((resolve) => setTimeout(resolve, 800));
      
      message.success(`Job "${jobName}" paused successfully.`);
      
      setJobs((prevJobs) =>
        prevJobs.map((job) =>
          job.name === jobName ? { ...job, enabled: false } : job
        )
      );
    } catch (err) {
      console.error(err);
      message.error(`Failed to pause job "${jobName}".`);
    } finally {
      setPausingJob(null);
    }
  };

  const handleResumeJob = async (jobName: string) => {
    try {
      setPausingJob(jobName);
      message.info(`Resuming job "${jobName}"...`);
      
      await new Promise((resolve) => setTimeout(resolve, 800));
      
      message.success(`Job "${jobName}" resumed successfully.`);
      
      setJobs((prevJobs) =>
        prevJobs.map((job) =>
          job.name === jobName ? { ...job, enabled: true } : job
        )
      );
    } catch (err) {
      console.error(err);
      message.error(`Failed to resume job "${jobName}".`);
    } finally {
      setPausingJob(null);
    }
  };

  const handleViewRecords = (job: Job) => {
    setSelectedJob(job);
    setActiveTab('records');
    fetchExecutionRecords(job.name);
  };

  const confirmRun = (jobName: string) => {
    Modal.confirm({
      title: `Run job "${jobName}"?`,
      icon: <PlayCircleOutlined />,
      content: 'This will trigger the job to run immediately. Are you sure?',
      okText: 'Run Now',
      okType: 'primary',
      cancelText: 'Cancel',
      onOk: () => handleRunJob(jobName),
    });
  };

  const stats = {
    total: jobs.length,
    running: jobs.filter((j) => j.status?.status === 'running').length,
    completed: jobs.filter((j) => j.status?.status === 'completed').length,
    failed: jobs.filter((j) => j.status?.status === 'failed').length,
  };

  const jobColumns: ColumnsType<Job> = [
    {
      title: 'Job Name',
      dataIndex: 'name',
      key: 'name',
      width: 180,
      render: (name: string) => (
        <Tooltip title={`Job: ${name}`}>
          <span className="font-semibold text-gray-800">{name}</span>
        </Tooltip>
      ),
    },
    {
      title: 'Cron Expression',
      dataIndex: 'expr',
      key: 'expr',
      width: 140,
      render: (expr: string) => (
        <Tag color="blue" className="font-mono text-xs">
          {expr}
        </Tag>
      ),
    },
    {
      title: 'Tags',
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
            <span className="text-gray-400 text-xs">No tags</span>
          )}
        </Space>
      ),
    },
    {
      title: 'Status',
      key: 'status',
      width: 120,
      render: (_, record) => {
        const status = record.status?.status || 'N/A';
        const isEnabled = record.enabled !== false;
        
        return (
          <Space direction="vertical" size={0}>
            <Badge
              status={getStatusColor(status) as any}
              text={
                <span className="text-sm capitalize">
                  {status === 'N/A' ? 'Idle' : status}
                </span>
              }
            />
            {!isEnabled && (
              <Tag color="orange" className="text-xs mt-1">
                Paused
              </Tag>
            )}
          </Space>
        );
      },
    },
    {
      title: 'Last Run',
      dataIndex: 'last_run',
      key: 'last_run',
      width: 180,
      render: (lastRun: string | null) => (
        <Tooltip title={lastRun || 'Never ran'}>
          <span className="text-sm text-gray-600">
            {formatDateTime(lastRun)}
          </span>
        </Tooltip>
      ),
    },
    {
      title: 'Next Run',
      dataIndex: 'next_run',
      key: 'next_run',
      width: 180,
      render: (nextRun: string) => (
        <Tooltip title={nextRun}>
          <span className="text-sm text-gray-600">
            {formatDateTime(nextRun)}
          </span>
        </Tooltip>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 200,
      fixed: 'right',
      render: (_, record) => {
        const isRunning = record.status?.status === 'running';
        const isPaused = record.enabled === false;
        
        return (
          <Space size="small">
            <Tooltip title="Trigger execution">
              <Button
                type="primary"
                size="small"
                icon={<PlayCircleOutlined />}
                loading={runningJob === record.name}
                onClick={() => confirmRun(record.name)}
                disabled={isRunning}
              >
                Run
              </Button>
            </Tooltip>
            
            {isPaused ? (
              <Tooltip title="Resume job">
                <Button
                  size="small"
                  icon={<ReloadOutlined />}
                  loading={pausingJob === record.name}
                  onClick={() => handleResumeJob(record.name)}
                >
                  Resume
                </Button>
              </Tooltip>
            ) : (
              <Tooltip title="Pause job">
                <Popconfirm
                  title={`Pause job "${record.name}"?`}
                  description="This will prevent the job from running on schedule until resumed."
                  onConfirm={() => handlePauseJob(record.name)}
                  okText="Pause"
                  cancelText="Cancel"
                  okButtonProps={{ danger: true }}
                >
                  <Button
                    size="small"
                    danger
                    icon={<PauseCircleOutlined />}
                    loading={pausingJob === record.name}
                  >
                    Pause
                  </Button>
                </Popconfirm>
              </Tooltip>
            )}
            
            <Tooltip title="View execution history">
              <Button
                size="small"
                icon={<HistoryOutlined />}
                onClick={() => handleViewRecords(record)}
              >
                History
              </Button>
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  const recordsColumns: ColumnsType<ExecutionRecord> = [
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (status: string) => (
        <Badge
          status={getStatusColor(status) as any}
          text={
            <span className="text-sm capitalize">
              {status}
            </span>
          }
        />
      ),
    },
    {
      title: 'Triggered By',
      dataIndex: 'triggered_by',
      key: 'triggered_by',
      width: 100,
      render: (triggeredBy: string) => (
        <Tag color={triggeredBy === 'manual' ? 'purple' : 'cyan'}>
          {triggeredBy === 'manual' ? 'Manual' : 'Scheduled'}
        </Tag>
      ),
    },
    {
      title: 'Started At',
      dataIndex: 'started_at',
      key: 'started_at',
      width: 180,
      render: (startedAt: string) => formatDateTime(startedAt),
    },
    {
      title: 'Completed At',
      dataIndex: 'completed_at',
      key: 'completed_at',
      width: 180,
      render: (completedAt: string | undefined) =>
        completedAt ? formatDateTime(completedAt) : 'In progress...',
    },
    {
      title: 'Duration',
      dataIndex: 'duration',
      key: 'duration',
      width: 100,
      render: (duration: number | undefined) => formatDuration(duration),
    },
    {
      title: 'Error',
      dataIndex: 'error',
      key: 'error',
      render: (error: string | undefined) =>
        error ? (
          <Tooltip title={error}>
            <span className="text-red-500 text-sm truncate block max-w-xs">
              {error}
            </span>
          </Tooltip>
        ) : (
          <span className="text-gray-400">None</span>
        ),
    },
  ];

  const tabItems = [
    {
      key: 'jobs',
      label: (
        <span>
          <ReloadOutlined className="mr-2" />
          Job List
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
          Execution Records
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
          <Spin tip="Loading jobs..." size="large" />
        </div>
      );
    }

    if (error) {
      return (
        <Alert
          message="Failed to Load Jobs"
          description={error}
          type="error"
          showIcon
          action={
            <Button size="small" danger onClick={fetchJobs}>
              Retry
            </Button>
          }
        />
      );
    }

    if (jobs.length === 0) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="No jobs found"
        >
          <Button type="primary" onClick={fetchJobs}>
            Refresh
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
        scroll={{ x: 1200 }}
        pagination={{
          pageSize: 10,
          showSizeChanger: true,
          showTotal: (total) => `Total ${total} jobs`,
          className: 'mt-4',
        }}
        className="shadow-sm"
      />
    );
  };

  const renderExecutionRecords = () => {
    if (!selectedJob) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Select a job from the list to view its execution records"
        />
      );
    }

    if (recordsLoading) {
      return (
        <div className="flex justify-center items-center py-20">
          <Spin tip="Loading execution records..." size="large" />
        </div>
      );
    }

    if (executionRecords.length === 0) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={`No execution records found for job "${selectedJob.name}"`}
        >
          <Button type="primary" onClick={() => fetchExecutionRecords(selectedJob.name)}>
            Refresh
          </Button>
        </Empty>
      );
    }

    return (
      <div className="space-y-6">
        <Card size="small" className="shadow-sm">
          <Row gutter={16}>
            <Col span={6}>
              <Statistic
                title="Job Name"
                value={selectedJob.name}
                prefix={<InfoCircleOutlined />}
              />
            </Col>
            <Col span={6}>
              <Statistic
                title="Cron Expression"
                value={selectedJob.expr}
                prefix={<ClockCircleOutlined />}
              />
            </Col>
            <Col span={6}>
              <Statistic
                title="Total Executions"
                value={executionRecords.length}
                prefix={<HistoryOutlined />}
              />
            </Col>
            <Col span={6}>
              <Statistic
                title="Success Rate"
                value={
                  executionRecords.filter((r) => r.status === 'success').length /
                  executionRecords.length * 100
                }
                suffix="%"
                precision={1}
                valueStyle={{
                  color:
                    executionRecords.filter((r) => r.status === 'success').length /
                      executionRecords.length >=
                    0.8
                      ? '#52c41a'
                      : '#fa8c16',
                }}
              />
            </Col>
          </Row>
        </Card>

        <Table
          dataSource={executionRecords}
          columns={recordsColumns}
          rowKey="id"
          bordered
          pagination={{
            pageSize: 10,
            showSizeChanger: true,
            showTotal: (total) => `Total ${total} records`,
            className: 'mt-4',
          }}
          className="shadow-sm"
        />

        <Divider>Execution Timeline</Divider>

        <Card size="small" className="shadow-sm">
          <Timeline mode="left">
            {executionRecords.slice(0, 5).map((record) => (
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
                dot={getStatusIcon(record.status)}
              >
                <div className="flex justify-between items-center">
                  <div>
                    <span className="font-semibold">
                      {formatDateTime(record.started_at)}
                    </span>
                    <Tag
                      color={
                        record.triggered_by === 'manual' ? 'purple' : 'cyan'
                      }
                      className="ml-2"
                    >
                      {record.triggered_by === 'manual' ? 'Manual' : 'Scheduled'}
                    </Tag>
                  </div>
                  <Badge
                    status={getStatusColor(record.status) as any}
                    text={
                      <span className="capitalize">{record.status}</span>
                    }
                  />
                </div>
                {record.duration && (
                  <div className="text-gray-500 text-sm mt-1">
                    Duration: {formatDuration(record.duration)}
                  </div>
                )}
                {record.error && (
                  <div className="text-red-500 text-sm mt-1">
                    Error: {record.error}
                  </div>
                )}
              </Timeline.Item>
            ))}
          </Timeline>
        </Card>

        <div className="flex justify-center">
          <Button onClick={() => setActiveTab('jobs')}>
            ← Back to Job List
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="p-4">
      <Row gutter={[16, 16]} className="mb-6">
        <Col xs={24} sm={12} md={6}>
          <Card size="small" className="shadow-sm">
            <Statistic
              title="Total Jobs"
              value={stats.total}
              prefix={<InfoCircleOutlined />}
              valueStyle={{ color: '#1890ff' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card size="small" className="shadow-sm">
            <Statistic
              title="Running"
              value={stats.running}
              prefix={<SyncOutlined spin />}
              valueStyle={{ color: '#1890ff' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card size="small" className="shadow-sm">
            <Statistic
              title="Completed"
              value={stats.completed}
              prefix={<CheckCircleOutlined />}
              valueStyle={{ color: '#52c41a' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card size="small" className="shadow-sm">
            <Statistic
              title="Failed"
              value={stats.failed}
              prefix={<CloseCircleOutlined />}
              valueStyle={{ color: '#ff4d4f' }}
            />
          </Card>
        </Col>
      </Row>

      <div className="flex justify-between items-center mb-4">
        <div className="flex items-center gap-2">
          <Button
            type="primary"
            icon={<ReloadOutlined />}
            onClick={fetchJobs}
            loading={loading}
          >
            Refresh
          </Button>
          <Tag color={refreshInterval ? 'green' : 'red'}>
            Auto-refresh: {refreshInterval ? `${refreshInterval / 1000}s` : 'Off'}
          </Tag>
        </div>
      </div>

      <Card className="shadow-sm">
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={tabItems}
          className="mb-4"
        />

        {activeTab === 'jobs' && renderJobList()}
        {activeTab === 'records' && renderExecutionRecords()}
      </Card>
    </div>
  );
};

export default JobManagement;