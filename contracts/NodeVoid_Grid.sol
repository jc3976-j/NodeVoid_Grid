pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract GhostComputingPool is ZamaEthereumConfig {
    
    struct Task {
        string taskId;                  
        euint32 encryptedTask;          
        uint256 rewardAmount;           
        uint256 deadline;               
        address requester;              
        bool isCompleted;               
        uint32 decryptedResult;         
    }
    
    struct Node {
        address nodeAddress;            
        uint256 reputation;             
        uint256 completedTasks;         
    }
    
    mapping(string => Task) public tasks;
    mapping(address => Node) public nodes;
    
    string[] public taskIds;
    address[] public nodeAddresses;
    
    event TaskCreated(string indexed taskId, address indexed requester);
    event TaskCompleted(string indexed taskId, uint32 decryptedResult, address indexed node);
    event NodeRegistered(address indexed node);
    event ReputationUpdated(address indexed node, uint256 reputation);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createTask(
        string calldata taskId,
        externalEuint32 encryptedTask,
        bytes calldata inputProof,
        uint256 rewardAmount,
        uint256 deadline
    ) external {
        require(bytes(tasks[taskId].taskId).length == 0, "Task already exists");
        require(FHE.isInitialized(FHE.fromExternal(encryptedTask, inputProof)), "Invalid encrypted input");
        
        tasks[taskId] = Task({
            taskId: taskId,
            encryptedTask: FHE.fromExternal(encryptedTask, inputProof),
            rewardAmount: rewardAmount,
            deadline: deadline,
            requester: msg.sender,
            isCompleted: false,
            decryptedResult: 0
        });
        
        FHE.allowThis(tasks[taskId].encryptedTask);
        FHE.makePubliclyDecryptable(tasks[taskId].encryptedTask);
        
        taskIds.push(taskId);
        emit TaskCreated(taskId, msg.sender);
    }
    
    function registerNode() external {
        require(nodes[msg.sender].nodeAddress == address(0), "Node already registered");
        
        nodes[msg.sender] = Node({
            nodeAddress: msg.sender,
            reputation: 100,
            completedTasks: 0
        });
        
        nodeAddresses.push(msg.sender);
        emit NodeRegistered(msg.sender);
    }
    
    function completeTask(
        string calldata taskId,
        bytes memory abiEncodedClearResult,
        bytes memory decryptionProof
    ) external {
        require(bytes(tasks[taskId].taskId).length > 0, "Task does not exist");
        require(!tasks[taskId].isCompleted, "Task already completed");
        require(block.timestamp <= tasks[taskId].deadline, "Task deadline has passed");
        require(nodes[msg.sender].nodeAddress != address(0), "Node not registered");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(tasks[taskId].encryptedTask);
        
        FHE.checkSignatures(cts, abiEncodedClearResult, decryptionProof);
        
        uint32 decodedResult = abi.decode(abiEncodedClearResult, (uint32));
        
        tasks[taskId].decryptedResult = decodedResult;
        tasks[taskId].isCompleted = true;
        
        nodes[msg.sender].completedTasks++;
        nodes[msg.sender].reputation += 10;
        
        emit TaskCompleted(taskId, decodedResult, msg.sender);
        emit ReputationUpdated(msg.sender, nodes[msg.sender].reputation);
    }
    
    function getTask(string calldata taskId) external view returns (
        string memory,
        uint256,
        uint256,
        address,
        bool,
        uint32
    ) {
        require(bytes(tasks[taskId].taskId).length > 0, "Task does not exist");
        Task storage task = tasks[taskId];
        
        return (
            task.taskId,
            task.rewardAmount,
            task.deadline,
            task.requester,
            task.isCompleted,
            task.decryptedResult
        );
    }
    
    function getNode(address nodeAddress) external view returns (
        uint256,
        uint256
    ) {
        require(nodes[nodeAddress].nodeAddress != address(0), "Node not registered");
        Node storage node = nodes[nodeAddress];
        
        return (
            node.reputation,
            node.completedTasks
        );
    }
    
    function getAllTaskIds() external view returns (string[] memory) {
        return taskIds;
    }
    
    function getAllNodeAddresses() external view returns (address[] memory) {
        return nodeAddresses;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}