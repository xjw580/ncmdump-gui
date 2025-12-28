import React, { useEffect, useMemo } from 'react'
import { useState } from 'react'
import {
  Button,
  createTableColumn,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Field,
  Input,
  Radio,
  RadioGroup,
  SpinButton,
  TableColumnDefinition,
  TableColumnSizingOptions,
  useTableColumnSizing_unstable,
  useTableFeatures,
  TableHeaderCellProps,
  Menu,
  MenuTrigger,
  MenuPopover,
  MenuList,
  MenuItem,
  Badge,
} from '@fluentui/react-components'
import {
  TableBody,
  TableCell,
  TableRow,
  Table,
  TableHeader,
  TableHeaderCell,
  TableCellLayout,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import {
  ClockRegular,
  CheckmarkRegular,
  DismissRegular,
  DocumentArrowRightRegular,
  DocumentAddRegular,
  DeleteRegular,
  DeleteDismissRegular,
  FolderAddRegular,
  WindowPlayRegular,
  FastForwardRegular,
  FilterRegular,
  ArrowClockwiseRegular,
  FolderOpenRegular,
} from '@fluentui/react-icons'

import { Status, Item, SaveTo } from './types'
import { SelectFiles, SelectFolder, SelectFilesFromFolder, ProcessFiles, OpenFileLocation } from '../wailsjs/go/main/App'
import { Load, Save } from '../wailsjs/go/utils/ConfigManager'
import { main } from '../wailsjs/go/models'
import { EventsOn, OnFileDrop } from '../wailsjs/runtime/runtime'

const statusOrder: Record<Status, number> = {
  'error': 0,
  'processing': 1,
  'pending': 2,
  'skipped': 3,
  'done': 4,
}

const columnsDef: TableColumnDefinition<Item>[] = [
  createTableColumn<Item>({
    columnId: 'status',
    renderHeaderCell: () => <>状态</>,
    compare: (a, b) => {
      return statusOrder[a.status] - statusOrder[b.status]
    },
  }),
  createTableColumn<Item>({
    columnId: 'file',
    renderHeaderCell: () => <>文件</>,
    compare: (a, b) => {
      return a.file.localeCompare(b.file)
    },
  }),
  createTableColumn<Item>({
    columnId: 'operation',
    renderHeaderCell: () => <>操作</>,
  }),
]

const useStyles = makeStyles({
  iconGreen: {
    color: tokens.colorPaletteGreenForeground1,
  },
  iconRed: {
    color: tokens.colorPaletteRedForeground1,
  },
  iconYellow: {
    color: tokens.colorPaletteYellowForeground1,
  },
  iconBlue: {
    color: tokens.colorPaletteBlueForeground2,
  },
})

let loaded = false

export const App = () => {
  const styles = useStyles()

  const [items, setItems] = useState<Item[]>([])
  const isProcessing = useMemo(() => {
    return items.some(item => item.status === 'processing')
  }, [items])

  const [saveTo, setSaveTo] = useState<SaveTo>('original')
  const [savePath, setSavePath] = useState('')
  const [maxWorkers, setMaxWorkers] = useState(3)

  const [message, setMessage] = useState('')
  const [open, setOpen] = useState(false)

  const [statusFilter, setStatusFilter] = useState<Status | 'all'>('all')
  const [sortColumn, setSortColumn] = useState<'status' | 'file' | null>('status')
  const [sortDirection, setSortDirection] = useState<'ascending' | 'descending'>('ascending')

  const filteredAndSortedItems = useMemo(() => {
    let result = statusFilter === 'all'
      ? [...items]
      : items.filter(item => item.status === statusFilter)

    if (sortColumn) {
      result.sort((a, b) => {
        let comparison = 0
        if (sortColumn === 'status') {
          comparison = statusOrder[a.status] - statusOrder[b.status]
        } else if (sortColumn === 'file') {
          comparison = a.file.localeCompare(b.file)
        }
        return sortDirection === 'ascending' ? comparison : -comparison
      })
    }
    return result
  }, [items, statusFilter, sortColumn, sortDirection])

  const statusCounts = useMemo(() => {
    return {
      all: items.length,
      pending: items.filter(i => i.status === 'pending').length,
      processing: items.filter(i => i.status === 'processing').length,
      done: items.filter(i => i.status === 'done').length,
      skipped: items.filter(i => i.status === 'skipped').length,
      error: items.filter(i => i.status === 'error').length,
    }
  }, [items])

  const handleSort = (column: 'status' | 'file') => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === 'ascending' ? 'descending' : 'ascending')
    } else {
      setSortColumn(column)
      setSortDirection('ascending')
    }
  }

  const [columns] = React.useState<TableColumnDefinition<Item>[]>(columnsDef)
  const [columnSizingOptions] = React.useState<TableColumnSizingOptions>({
    status: {
      idealWidth: 100,
      minWidth: 100,
    },
    file: {
      idealWidth: 1000,
      minWidth: 150,
    },
    operation: {
      idealWidth: 220,
      minWidth: 220,
    },
  })

  // eslint-disable-next-line @typescript-eslint/naming-convention
  const { columnSizing_unstable, tableRef } = useTableFeatures(
    {
      columns,
      items: filteredAndSortedItems,
    },
    [useTableColumnSizing_unstable({ columnSizingOptions })]
  )

  // return the icon based on the status
  const statusMapIcon = (status: Status) => {
    switch (status) {
      case 'pending':
        return <ClockRegular />
      case 'processing':
        return <DocumentArrowRightRegular className={styles.iconYellow} />
      case 'done':
        return <CheckmarkRegular className={styles.iconGreen} />
      case 'error':
        return <DismissRegular className={styles.iconRed} />
      case 'skipped':
        return <FastForwardRegular className={styles.iconBlue} />
      default:
    }
  }

  // return the text based on the status
  const statusMapText = (status: Status) => {
    switch (status) {
      case 'pending':
        return '等待'
      case 'processing':
        return '处理'
      case 'done':
        return '完成'
      case 'error':
        return '错误'
      case 'skipped':
        return '已跳过'
    }
  }

  const selectFiles = () => {
    if (isProcessing) {
      return
    }
    SelectFiles().then(files => {
      for (const file of files) {
        setItems(prev => [...prev, { file, status: 'pending' }])
      }
    })
  }

  const selectFilesFromFolder = () => {
    if (isProcessing) {
      return
    }
    SelectFilesFromFolder('ncm').then(files => {
      for (const file of files) {
        setItems(prev => [...prev, { file, status: 'pending' }])
      }
    })
  }

  const retryAllErrors = () => {
    if (isProcessing) {
      return
    }
    setItems(prev =>
      prev.map(item => item.status === 'error' ? { ...item, status: 'pending' } : item)
    )
  }

  const retrySingle = (index: number) => {
    if (isProcessing) {
      return
    }
    setItems(prev => {
      const newItems = [...prev]
      if (newItems[index].status === 'error') {
        newItems[index].status = 'pending'
      }
      return newItems
    })
  }

  const openFileLocation = (filePath: string) => {
    OpenFileLocation(filePath).catch(err => {
      console.error('Failed to open file location:', err)
    })
  }

  const showDialog = (message: string) => {
    setMessage(message)
    setOpen(true)
  }

  const startProcess = async () => {
    // 未添加文件时
    if (items.length === 0) {
      showDialog('当前文件列表为空，请先添加文件。')
      return
    }
    // 检查所有文件是否都已处理完毕
    let isAllFinished = true
    for (const item of items) {
      if (item.status === 'pending') {
        isAllFinished = false
        break
      }
    }
    if (isAllFinished) {
      showDialog('当前文件列表已全部处理完毕，请重新添加新的文件。')
      return
    }
    if (saveTo === 'custom' && savePath === '') {
      showDialog('保存路径为空，请先设置保存路径。')
      return
    }
    const ncmFiles: main.NcmFile[] = []
    items.forEach(item => {
      ncmFiles.push({
        Name: item.file,
        Status: item.status,
      })
    })
    ProcessFiles(ncmFiles, savePath, maxWorkers).then(() => {})
  }

  useEffect(() => {
    EventsOn('file-status-changed', (index: number, status: Status) => {
      setItems(prev => {
        const newItems = [...prev]
        newItems[index].status = status
        return newItems
      })
    })
    Load().then(res => {
      setSaveTo(res.save_to as SaveTo)
      setSavePath(res.path)
      setMaxWorkers(res.max_workers || 3)
      loaded = true
    })
  }, [])

  useEffect(() => {
    if (loaded) {
      Save({
        save_to: saveTo,
        path: savePath,
        max_workers: maxWorkers,
      }).then(_ => {})
    }
  }, [saveTo, savePath, maxWorkers])

  OnFileDrop((_x, _y, paths) => {
    let length = paths.length
    for (const path of paths) {
      // only end with ncm
      if (!path.endsWith('.ncm')) {
        length--
        continue
      }
      setItems(prev => [...prev, { file: path, status: 'pending' }])
    }
  }, false)

  return (
    <div className="p-3">
      <Dialog
        // this controls the dialog open state
        open={open}
        onOpenChange={(event, data) => {
          // it is the users responsibility to react accordingly to the open state change
          setOpen(data.open)
        }}
      >
        <DialogSurface style={{ width: '400px' }}>
          <DialogBody>
            <DialogTitle>警告</DialogTitle>
            <DialogContent>{message}</DialogContent>
            <DialogActions>
              <DialogTrigger disableButtonEnhancement>
                <Button appearance="primary">关闭</Button>
              </DialogTrigger>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
      <div className="flex space-between gap-3">
        <Button onClick={selectFiles} icon={<DocumentAddRegular />}>
          添加文件
        </Button>
        <Button onClick={selectFilesFromFolder} icon={<FolderAddRegular />}>添加目录</Button>
        <Button
          onClick={() => {
            if (!isProcessing) {
              setItems([])
            }
          }}
          icon={<DeleteDismissRegular />}
        >
          清除列表
        </Button>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button icon={<FilterRegular />}>
              筛选: {statusFilter === 'all' ? '全部' : statusMapText(statusFilter as Status)}
              {statusFilter !== 'all' && (
                <Badge appearance="filled" color="informative" size="small">
                  {statusCounts[statusFilter]}
                </Badge>
              )}
            </Button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={() => setStatusFilter('all')}>
                全部 ({statusCounts.all})
              </MenuItem>
              <MenuItem onClick={() => setStatusFilter('error')}>
                错误 ({statusCounts.error})
              </MenuItem>
              <MenuItem onClick={() => setStatusFilter('processing')}>
                处理中 ({statusCounts.processing})
              </MenuItem>
              <MenuItem onClick={() => setStatusFilter('pending')}>
                等待 ({statusCounts.pending})
              </MenuItem>
              <MenuItem onClick={() => setStatusFilter('skipped')}>
                已跳过 ({statusCounts.skipped})
              </MenuItem>
              <MenuItem onClick={() => setStatusFilter('done')}>
                完成 ({statusCounts.done})
              </MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
        <Button
          onClick={retryAllErrors}
          icon={<ArrowClockwiseRegular />}
          disabled={isProcessing || statusCounts.error === 0}
        >
          重试所有失败 ({statusCounts.error})
        </Button>
        <Button
          appearance="primary"
          icon={<WindowPlayRegular />}
          onClick={() => {
            startProcess()
          }}
          disabled={isProcessing}
        >
          {isProcessing ? '处理中...' : '开始处理'}
        </Button>
      </div>
      <div className="mt-3">
        <Field label="保存转换后的文件到">
          <RadioGroup
            layout="horizontal"
            value={saveTo}
            onChange={(_, data) => {
              setSaveTo(data.value as SaveTo)
              if (data.value === 'original') {
                setSavePath('')
              }
            }}
          >
            <Radio value="original" label="源文件所在目录" />
            <Radio value="custom" label="自定义保存目录" />
            {saveTo === 'custom' && (
              <Input
                placeholder="点击来选择保存目录"
                value={savePath}
                readOnly
                style={{ flexGrow: 1 }}
                onClick={() => {
                  SelectFolder().then(path => {
                    if (path) {
                      setSavePath(path)
                    }
                  })
                }}
              />
            )}
          </RadioGroup>
        </Field>
      </div>
      <div className="mt-3">
        <Field
          label="并发处理数"
          hint="同时处理的文件数量。机械硬盘建议 2-4，固态硬盘可设置 8-16"
        >
          <SpinButton
            value={maxWorkers}
            onChange={(_, data) => {
              const value = data.value ?? data.displayValue
              if (value !== undefined && value !== null) {
                const num = typeof value === 'number' ? value : parseInt(value)
                if (!isNaN(num) && num >= 1 && num <= 32) {
                  setMaxWorkers(num)
                }
              }
            }}
            min={1}
            max={32}
            style={{ width: '150px' }}
          />
        </Field>
      </div>
      <Table
        ref={tableRef}
        arial-label="Default table"
        style={{ minWidth: '510px' }}
        size="small"
        className="mt-3"
      >
        <TableHeader>
          <TableRow>
            {columns.map(column => {
              const canSort = column.columnId === 'status' || column.columnId === 'file'
              return (
                <TableHeaderCell
                  key={column.columnId}
                  {...columnSizing_unstable.getTableHeaderCellProps(column.columnId)}
                  onClick={canSort ? () => handleSort(column.columnId as 'status' | 'file') : undefined}
                  sortDirection={sortColumn === column.columnId ? sortDirection : undefined}
                  style={canSort ? { cursor: 'pointer' } : undefined}
                >
                  {column.renderHeaderCell()}
                </TableHeaderCell>
              )
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {filteredAndSortedItems.map((file, displayIndex) => {
            const index = items.indexOf(file)
            return (
            <TableRow
              key={displayIndex}
              onContextMenu={(e) => {
                e.preventDefault()
                openFileLocation(file.file)
              }}
            >
              <TableCell>
                <TableCellLayout media={statusMapIcon(file.status)}>
                  {statusMapText(file.status)}
                </TableCellLayout>
              </TableCell>
              <TableCell>{file.file}</TableCell>
              <TableCell>
                <div style={{ display: 'flex', gap: '4px' }}>
                  {file.status === 'error' && (
                    <Button
                      size="small"
                      icon={<ArrowClockwiseRegular />}
                      appearance="transparent"
                      onClick={() => retrySingle(index)}
                      disabled={isProcessing}
                    >
                      重试
                    </Button>
                  )}
                  <Button
                    size="small"
                    icon={<FolderOpenRegular />}
                    appearance="transparent"
                    onClick={() => openFileLocation(file.file)}
                  >
                    打开
                  </Button>
                  <Button
                    size="small"
                    icon={<DeleteRegular />}
                    appearance="transparent"
                    onClick={() => {
                      setItems(prev => prev.filter((_, i) => i !== index))
                    }}
                  >
                    移除
                  </Button>
                </div>
              </TableCell>
            </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}

export default App
