// TEMPORARY layout-measuring harness (to be deleted): every API call answers with an empty list.
import axios from 'axios';
axios.defaults.adapter = async (config) => ({ data: [], status: 200, statusText: 'OK', headers: {}, config });
