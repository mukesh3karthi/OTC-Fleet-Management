const router=require('express').Router();
const c=require('../controllers/vendorController');
router.get('/',c.list);
router.post('/',c.save);
router.get('/:id',c.detail);
router.patch('/:id',c.save);
router.post('/:id/documents/:slot',c.upload);
router.get('/:id/documents/:slot',c.download);
module.exports=router;
