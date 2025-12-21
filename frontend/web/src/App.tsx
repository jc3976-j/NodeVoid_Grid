import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface ComputingTask {
  id: string;
  name: string;
  encryptedValueHandle: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  nodeReputation: number;
  status: 'pending' | 'processing' | 'completed';
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [tasks, setTasks] = useState<ComputingTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newTaskData, setNewTaskData] = useState({ name: "", value: "", description: "", nodeReputation: 5 });
  const [selectedTask, setSelectedTask] = useState<ComputingTask | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [tasksPerPage] = useState(5);
  const [stats, setStats] = useState({ total: 0, pending: 0, processing: 0, completed: 0, verified: 0 });
  const [showAnnouncement, setShowAnnouncement] = useState(true);
  const [announcements] = useState([
    { id: 1, title: "System Update", content: "FHE encryption layer upgraded to v2.1", time: "2 hours ago" },
    { id: 2, title: "Node Maintenance", content: "Scheduled maintenance for 10 nodes", time: "1 day ago" },
    { id: 3, title: "New Feature", content: "Homomorphic verification now available", time: "3 days ago" }
  ]);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || !initialize) return;
      try {
        await initialize();
      } catch (error) {
        console.error('FHEVM init failed:', error);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize]);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        await loadTasks();
      } catch (error) {
        console.error('Load failed:', error);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [isConnected]);

  const loadTasks = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setTasks([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const tasksList: ComputingTask[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          tasksList.push({
            id: businessId,
            name: businessData.name,
            encryptedValueHandle: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            nodeReputation: Math.floor(Math.random() * 100),
            status: businessData.isVerified ? 'completed' : Math.random() > 0.5 ? 'processing' : 'pending'
          });
        } catch (e) {
          console.error('Error loading task:', e);
        }
      }
      
      setTasks(tasksList);
      updateStats(tasksList);
    } catch (e) {
      console.error('Failed to load tasks:', e);
      setTasks([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (taskList: ComputingTask[]) => {
    const total = taskList.length;
    const pending = taskList.filter(t => t.status === 'pending').length;
    const processing = taskList.filter(t => t.status === 'processing').length;
    const completed = taskList.filter(t => t.status === 'completed').length;
    const verified = taskList.filter(t => t.isVerified).length;
    setStats({ total, pending, processing, completed, verified });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create tasks" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing..." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createTask = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingTask(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Encrypting and creating task..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const taskValue = parseInt(newTaskData.value) || 0;
      const businessId = `task-${Date.now()}`;
      
      const encryptedResult = await encrypt(await contract.getAddress(), address, taskValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newTaskData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newTaskData.nodeReputation) || 5,
        0,
        newTaskData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Confirming transaction..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Task created successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadTasks();
      setShowCreateModal(false);
      setNewTaskData({ name: "", value: "", description: "", nodeReputation: 5 });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected") 
        ? "Transaction rejected" 
        : "Creation failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingTask(false); 
    }
  };

  const handleDecryptClick = async (taskId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    return await decryptTask(taskId);
  };

  const decryptTask = async (taskId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Decrypting task..." });
    
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(taskId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(taskId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        await contractRead.getAddress(),
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(taskId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying on-chain..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadTasks();
      
      setTransactionStatus({ visible: true, status: "success", message: "Task decrypted and verified!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadTasks();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "FHE system is available" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      console.error('Availability check failed:', e);
    }
  };

  const filteredTasks = tasks.filter(task => {
    const matchesSearch = task.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         task.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = filterStatus === "all" || task.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const indexOfLastTask = currentPage * tasksPerPage;
  const indexOfFirstTask = indexOfLastTask - tasksPerPage;
  const currentTasks = filteredTasks.slice(indexOfFirstTask, indexOfLastTask);
  const totalPages = Math.ceil(filteredTasks.length / tasksPerPage);

  const renderChart = () => {
    const data = [
      { label: 'Pending', value: stats.pending, color: '#ff0066' },
      { label: 'Processing', value: stats.processing, color: '#00ccff' },
      { label: 'Completed', value: stats.completed, color: '#00ff99' },
      { label: 'Verified', value: stats.verified, color: '#ffcc00' }
    ];
    
    const maxValue = Math.max(...data.map(d => d.value), 1);
    
    return (
      <div className="chart-container">
        <h3>Task Distribution</h3>
        <div className="chart-bars">
          {data.map((item, index) => (
            <div key={index} className="chart-bar-container">
              <div className="chart-bar-label">{item.label}</div>
              <div className="chart-bar-bg">
                <div 
                  className="chart-bar-fill" 
                  style={{ 
                    width: `${(item.value / maxValue) * 100}%`,
                    backgroundColor: item.color
                  }}
                >
                  <span className="chart-bar-value">{item.value}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="terminal-spinner"></div>
      <p>Loading Ghost Computing Pool...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Ghost Computing Pool</h1>
          <span className="tagline">FHE-ENCRYPTED P2P COMPUTING</span>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailability}
            className="availability-btn"
          >
            Check FHE Status
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Task
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="dashboard-layout">
        <div className="sidebar">
          <div className="sidebar-section">
            <h3>System Stats</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-label">Total Tasks</div>
                <div className="stat-value">{stats.total}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Pending</div>
                <div className="stat-value">{stats.pending}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Processing</div>
                <div className="stat-value">{stats.processing}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Verified</div>
                <div className="stat-value">{stats.verified}</div>
              </div>
            </div>
          </div>
          
          {showAnnouncement && (
            <div className="sidebar-section">
              <div className="section-header">
                <h3>Announcements</h3>
                <button onClick={() => setShowAnnouncement(false)} className="close-btn">×</button>
              </div>
              <div className="announcements-list">
                {announcements.map(ann => (
                  <div key={ann.id} className="announcement-item">
                    <div className="announcement-title">{ann.title}</div>
                    <div className="announcement-content">{ann.content}</div>
                    <div className="announcement-time">{ann.time}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          {renderChart()}
        </div>
        
        <div className="main-content">
          <div className="content-header">
            <h2>Computing Tasks</h2>
            <div className="header-controls">
              <div className="search-box">
                <input 
                  type="text" 
                  placeholder="Search tasks..." 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <select 
                className="filter-select"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
              >
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="processing">Processing</option>
                <option value="completed">Completed</option>
              </select>
              <button 
                onClick={loadTasks} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "↻" : "↻"}
              </button>
            </div>
          </div>
          
          <div className="tasks-list">
            {currentTasks.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">🔒</div>
                <p>No encrypted tasks found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                >
                  Create First Task
                </button>
              </div>
            ) : currentTasks.map((task) => (
              <div 
                className={`task-item ${selectedTask?.id === task.id ? "selected" : ""} ${task.status}`} 
                key={task.id}
                onClick={() => setSelectedTask(task)}
              >
                <div className="task-header">
                  <div className="task-title">{task.name}</div>
                  <div className={`task-status ${task.status}`}>{task.status}</div>
                </div>
                <div className="task-description">{task.description}</div>
                <div className="task-meta">
                  <span>Node Rep: {task.nodeReputation}%</span>
                  <span>Created: {new Date(task.timestamp * 1000).toLocaleDateString()}</span>
                  <span>By: {task.creator.substring(0, 6)}...{task.creator.substring(38)}</span>
                </div>
                <div className="task-footer">
                  <div className="fhe-status">
                    {task.isVerified ? "✅ FHE Verified" : "🔐 Encrypted"}
                    {task.isVerified && (
                      <span className="decrypted-value">Value: {task.decryptedValue}</span>
                    )}
                  </div>
                  <button 
                    className={`decrypt-btn ${task.isVerified ? 'verified' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDecryptClick(task.id);
                    }}
                    disabled={!isConnected || task.isVerified}
                  >
                    {task.isVerified ? "Verified" : "Decrypt"}
                  </button>
                </div>
              </div>
            ))}
            
            {filteredTasks.length > tasksPerPage && (
              <div className="pagination">
                <button 
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                >
                  ←
                </button>
                <span>Page {currentPage} of {totalPages}</span>
                <button 
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                >
                  →
                </button>
              </div>
            )}
          </div>
          
          {!isConnected && (
            <div className="connection-notice">
              <div className="notice-icon">🔐</div>
              <div className="notice-content">
                <h4>Wallet Disconnected</h4>
                <p>Connect wallet to encrypt/decrypt tasks and interact with FHE system</p>
              </div>
            </div>
          )}
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>New Encrypted Task</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">×</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE Encryption Active</strong>
                <p>Task data will be encrypted with Zama FHE 🔐 (Integer only)</p>
              </div>
              
              <div className="form-group">
                <label>Task Name *</label>
                <input 
                  type="text" 
                  value={newTaskData.name} 
                  onChange={(e) => setNewTaskData({...newTaskData, name: e.target.value})} 
                  placeholder="Enter task name..." 
                />
              </div>
              
              <div className="form-group">
                <label>Encrypted Value (Integer) *</label>
                <input 
                  type="number" 
                  value={newTaskData.value} 
                  onChange={(e) => setNewTaskData({...newTaskData, value: e.target.value})} 
                  placeholder="Enter integer value..." 
                  step="1"
                  min="0"
                />
                <div className="input-hint">FHE Encrypted Integer</div>
              </div>
              
              <div className="form-group">
                <label>Node Reputation (1-100)</label>
                <input 
                  type="range" 
                  min="1" 
                  max="100" 
                  value={newTaskData.nodeReputation} 
                  onChange={(e) => setNewTaskData({...newTaskData, nodeReputation: parseInt(e.target.value)})} 
                />
                <div className="range-value">{newTaskData.nodeReputation}%</div>
              </div>
              
              <div className="form-group">
                <label>Description</label>
                <textarea 
                  value={newTaskData.description} 
                  onChange={(e) => setNewTaskData({...newTaskData, description: e.target.value})} 
                  placeholder="Task description..." 
                  rows={3}
                />
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createTask} 
                disabled={creatingTask || isEncrypting || !newTaskData.name || !newTaskData.value} 
                className="submit-btn"
              >
                {creatingTask || isEncrypting ? "Encrypting..." : "Create Task"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedTask && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Task Details</h2>
              <button onClick={() => setSelectedTask(null)} className="close-modal">×</button>
            </div>
            
            <div className="modal-body">
              <div className="task-detail-info">
                <div className="detail-row">
                  <span>Task ID:</span>
                  <strong>{selectedTask.id}</strong>
                </div>
                <div className="detail-row">
                  <span>Name:</span>
                  <strong>{selectedTask.name}</strong>
                </div>
                <div className="detail-row">
                  <span>Status:</span>
                  <span className={`status-badge ${selectedTask.status}`}>{selectedTask.status}</span>
                </div>
                <div className="detail-row">
                  <span>Creator:</span>
                  <strong>{selectedTask.creator.substring(0, 6)}...{selectedTask.creator.substring(38)}</strong>
                </div>
                <div className="detail-row">
                  <span>Created:</span>
                  <strong>{new Date(selectedTask.timestamp * 1000).toLocaleString()}</strong>
                </div>
                <div className="detail-row">
                  <span>Node Reputation:</span>
                  <strong>{selectedTask.nodeReputation}%</strong>
                </div>
              </div>
              
              <div className="data-section">
                <h3>Encrypted Data</h3>
                <div className="data-row">
                  <div className="data-label">Encrypted Value:</div>
                  <div className="data-value">
                    {selectedTask.isVerified ? 
                      `${selectedTask.decryptedValue} (FHE Verified)` : 
                      "🔒 FHE Encrypted Integer"
                    }
                  </div>
                  {!isConnected ? (
                   藩
                    <button className="decrypt-btn disabled">Connect to Decrypt</button>
                  ) : !isInitialized ? (
                    <button className="decrypt-btn disabled">Initializing...</button>
                  ) : (
                    <button 
                      className={`decrypt-btn ${selectedTask.isVerified ? 'verified' : ''}`}
                      onClick={() => handleDecryptClick(selectedTask.id)}
                    >
                      {selectedTask.isVerified ? "✅ Verified" : "🔓 Verify"}
                    </button>
                  )}
                </div>
                
                <div className="fhe-info">
                  <div className="fhe-icon">🔐</div>
                  <div>
                    <strong>Homomorphic Verification</strong>
                    <p>Data encrypted on-chain. Verify decryption with FHE.checkSignatures</p>
                  </div>
                </div>
              </div>
              
              <div className="description-section">
                <h3>Description</h3>
                <p>{selectedTask.description}</p>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setSelectedTask(null)} className="close-btn">Close</button>
              {!selectedTask.isVerified && isConnected && isInitialized && (
                <button 
                  onClick={() => handleDecryptClick(selectedTask.id)}
                  className="verify-btn"
                >
                  Verify on-chain
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className={`transaction-content ${transactionStatus.status}`}>
            <div className="transaction-icon">
              {transactionStatus.status === "pending" && <div className="spinner"></div>}
              {transactionStatus.status === "success" && "✓"}
              {transactionStatus.status === "error" && "✗"}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;