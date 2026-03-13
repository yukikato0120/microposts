class CreateMindMaps < ActiveRecord::Migration
  def change
    create_table :mind_maps do |t|
      t.string :title, null: false, default: '新しいマインドマップ'
      t.text :nodes_data
      t.timestamps null: false
    end
  end
end
