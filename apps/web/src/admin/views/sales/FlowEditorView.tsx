import { Navigate, useParams } from 'react-router-dom';

// Old address of the flow editor: flows are now edited as nodes in Wireflow.
export default function FlowEditorView() {
  const { id = '' } = useParams();
  return <Navigate to={`/admin/sales/wireflow?flow=${encodeURIComponent(id)}`} replace />;
}
