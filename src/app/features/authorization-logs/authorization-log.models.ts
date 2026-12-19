export interface AuthorizationLogFilter {
  branchId: string;
  userId: string;
  functionId: string;
  logStatus: string;
  verificationFlag: string;
}

export const DEFAULT_FILTERS: AuthorizationLogFilter = {
  branchId: '0001', userId: 'nazifa.islam', functionId: '0633011', logStatus: 'U', verificationFlag: '1',
};

export interface AuthorizationLogRow {
  branchId: string | null;
  queueId: string | null;
  functionId: string | null;
  tableName: string | null;
  tableRowid: string | null;
  columnName: string | null;
  dataType: string | null;
  oldValue: string | null;
  newValue: string | null;
  actionStatus: string | null;
  remarks: string | null;
  makeBy: string | null;
  makeDt: string | null;
  auth1stBy: string | null;
  auth2ndBy: string | null;
  auth1stDt: string | null;
  auth2ndDt: string | null;
  primaryTableFlag: string | null;
  logStatus: string | null;
  targetPath: string | null;
  functionNm: string | null;
  menuId: string | null;
  appMethodId: string | null;
}

export interface AuthorizationLogResult {
  items: AuthorizationLogRow[];
  totalCount: number;
  isSampleData: boolean;
}

export interface LogColumn { key: keyof AuthorizationLogRow; label: string; date?: boolean; }
export const LOG_COLUMNS: readonly LogColumn[] = [
  { key: 'branchId', label: 'Branch ID' }, { key: 'queueId', label: 'Queue ID' },
  { key: 'functionId', label: 'Function ID' }, { key: 'tableName', label: 'Table name' },
  { key: 'tableRowid', label: 'Table row ID' }, { key: 'columnName', label: 'Column name' },
  { key: 'dataType', label: 'Data type' }, { key: 'oldValue', label: 'Old value' },
  { key: 'newValue', label: 'New value' }, { key: 'actionStatus', label: 'Action status' },
  { key: 'remarks', label: 'Remarks' }, { key: 'makeBy', label: 'Made by' },
  { key: 'makeDt', label: 'Made at', date: true }, { key: 'auth1stBy', label: 'First authorized by' },
  { key: 'auth2ndBy', label: 'Second authorized by' }, { key: 'auth1stDt', label: 'First authorized at', date: true },
  { key: 'auth2ndDt', label: 'Second authorized at', date: true },
  { key: 'primaryTableFlag', label: 'Primary table flag' }, { key: 'logStatus', label: 'Log status' },
  { key: 'targetPath', label: 'Target path' }, { key: 'functionNm', label: 'Function name' },
  { key: 'menuId', label: 'Menu ID' }, { key: 'appMethodId', label: 'App method ID' },
];
